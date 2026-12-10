import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  fetchMacroSnapshot,
  parseMacroSnapshot,
  rotatePreviousDotPlot,
  snapshotsContentEqual,
  type MacroSnapshot,
} from '../src/services/macroFeedService';
import {
  briefContentEqual,
  generateMarketBrief,
  pacificQuotaDate,
  parseMarketBrief,
  type MarketBrief,
  type ProviderClient,
} from '../src/services/briefService';
import { createGeminiClient } from '../src/services/aiClients';

const dryRun = process.argv.includes('--dry-run');
const root = process.cwd();

function readJson<T>(relativePath: string): T {
  return JSON.parse(readFileSync(join(root, relativePath), 'utf8')) as T;
}

interface LocaleDictShape {
  briefFallback: {
    headline: string;
    marketMove: string;
    verdictImpact: string;
    watchToday: string;
  };
}

/** Cloudflare KV REST accessors. All operations are best-effort: when the
 * KV config vars are missing (or in dry-run) they degrade to no-ops. */
function kvConfig(): { token: string; accountId: string; namespaceId: string } | null {
  const token = process.env.CLOUDFLARE_API_TOKEN;
  const accountId = process.env.CLOUDFLARE_ACCOUNT_ID;
  const namespaceId = process.env.CF_KV_NAMESPACE_ID;
  if (!token || !accountId || !namespaceId || dryRun) return null;
  return { token, accountId, namespaceId };
}

function kvUrl(key: string): string | null {
  const cfg = kvConfig();
  if (!cfg) return null;
  return `https://api.cloudflare.com/client/v4/accounts/${cfg.accountId}/storage/kv/namespaces/${cfg.namespaceId}/values/${encodeURIComponent(key)}`;
}

async function readKv(key: string): Promise<string | null> {
  const cfg = kvConfig();
  const url = kvUrl(key);
  if (!cfg || !url) return null;
  try {
    const res = await fetch(url, { headers: { Authorization: `Bearer ${cfg.token}` } });
    if (!res.ok) {
      console.log(`[sync] KV read ${key}: HTTP ${res.status} (non-fatal)`);
      return null;
    }
    return await res.text();
  } catch (err) {
    console.log(`[sync] KV read ${key} failed (non-fatal): ${err instanceof Error ? err.message : String(err)}`);
    return null;
  }
}

async function writeKv(key: string, value: string): Promise<boolean> {
  const cfg = kvConfig();
  const url = kvUrl(key);
  if (!cfg || !url) {
    console.log(`[sync] KV write skipped for ${key} (missing token/account/namespace or dry-run)`);
    return false;
  }
  try {
    const res = await fetch(url, {
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${cfg.token}`,
        'Content-Type': 'text/plain',
      },
      body: value,
    });
    console.log(`[sync] KV write ${key}: HTTP ${res.status}`);
    return res.ok;
  } catch (err) {
    console.log(`[sync] KV write ${key} failed (non-fatal): ${err instanceof Error ? err.message : String(err)}`);
    return false;
  }
}

async function mirrorToKv(key: string, value: unknown): Promise<void> {
  await writeKv(key, JSON.stringify(value));
}

/**
 * Daily-quota state for the Gemini chain, persisted in KV so a model that
 * exhausts its Pacific-day RPD is skipped by later runs the same day
 * instead of being re-probed every 6 hours. Keyed by Pacific quota date:
 * a stale date means every model's quota has reset.
 */
const QUOTA_STATE_KEY = 'gemini-quota-state-v1';

interface QuotaState {
  datePacific: string;
  exhaustedModels: string[];
  updatedAt: string;
}

function parseQuotaState(raw: string | null, todayPacific: string): QuotaState {
  const fresh: QuotaState = { datePacific: todayPacific, exhaustedModels: [], updatedAt: '' };
  if (!raw) return fresh;
  try {
    const parsed = JSON.parse(raw) as Partial<QuotaState>;
    if (parsed.datePacific !== todayPacific || !Array.isArray(parsed.exhaustedModels)) return fresh;
    return {
      datePacific: todayPacific,
      exhaustedModels: parsed.exhaustedModels.filter((m): m is string => typeof m === 'string'),
      updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : '',
    };
  } catch {
    return fresh;
  }
}

async function main(): Promise<void> {
  const fallback = parseMacroSnapshot(readJson<unknown>('src/config/macroSnapshots/latest.json'));
  const existingBrief = parseMarketBrief(readJson<unknown>('src/config/macroSnapshots/latestBrief.json'));
  const en = readJson<LocaleDictShape>('src/i18n/locales/en.json');
  const ko = readJson<LocaleDictShape>('src/i18n/locales/ko.json');

  const asOfDate = new Date().toISOString().slice(0, 10);
  const fetched = await fetchMacroSnapshot({
    apiKey: process.env.FRED_API_KEY,
    fallback,
    asOfDate,
  });
  // Gate: validate the rotated snapshot before anything is written or mirrored.
  const snapshot = parseMacroSnapshot(rotatePreviousDotPlot(fetched, fallback));

  // Which Gemini models are already RPD-exhausted for today's Pacific
  // quota day? (KV-persisted; empty when KV is not configured.)
  const todayPacific = pacificQuotaDate(new Date());
  const quotaState = parseQuotaState(await readKv(QUOTA_STATE_KEY), todayPacific);
  const exhaustedModels = new Set<string>(quotaState.exhaustedModels);
  if (exhaustedModels.size > 0) {
    console.log(
      `[sync] gemini quota: skipping models exhausted for Pacific day ${todayPacific}: ${[...exhaustedModels].join(', ')}`,
    );
  }

  const clients: Partial<Record<string, ProviderClient>> = {};
  if (process.env.GEMINI_API_KEY) {
    clients.gemini = createGeminiClient({ apiKey: process.env.GEMINI_API_KEY });
  }

  console.log(`[sync] provider clients: gemini=${clients.gemini ? 'configured' : 'missing'}`);

  const generated = await generateMarketBrief({
    snapshot,
    clients,
    fallbackTemplates: { en: en.briefFallback, ko: ko.briefFallback },
    exhaustedModels,
    onQuotaExhausted: async (model) => {
      exhaustedModels.add(model);
      const state: QuotaState = {
        datePacific: todayPacific,
        exhaustedModels: [...exhaustedModels],
        updatedAt: new Date().toISOString(),
      };
      console.log(`[sync] gemini quota exhausted (Pacific ${todayPacific}): ${model} — persisted to KV`);
      await writeKv(QUOTA_STATE_KEY, JSON.stringify(state));
    },
    onStepError: (error) => {
      const status = error.status != null ? `HTTP ${error.status}` : error.classification;
      const code = error.errorCode ? ` code=${error.errorCode}` : '';
      console.log(
        `[sync] provider step failed: ${error.provider}/${error.model} (${status}, ${error.classification})${code}`,
      );
    },
  });
  const brief: MarketBrief = parseMarketBrief(generated);

  console.log(`[sync] macro sourceStatus=${snapshot.sourceStatus} asOf=${snapshot.asOfDate}`);
  console.log(`[sync] brief modelUsed=${brief.modelUsed} briefId=${brief.briefId}`);

  if (dryRun) {
    console.log('[sync] dry-run: files not written');
    console.log(JSON.stringify({ snapshot, brief }, null, 2));
    return;
  }

  // Idempotent writes: skip files whose content did not change so the 6h job
  // does not churn commits/redeploys on timestamp-only differences.
  const snapshotChanged = !snapshotsContentEqual(snapshot, fallback);
  const briefChanged = !briefContentEqual(brief, existingBrief);

  if (!snapshotChanged && !briefChanged) {
    console.log('[sync] no content changes; files and KV left untouched');
    return;
  }

  if (snapshotChanged) {
    writeFileSync(
      join(root, 'src/config/macroSnapshots/latest.json'),
      `${JSON.stringify(snapshot, null, 2)}\n`,
      'utf8',
    );
    await mirrorToKv('latest-macro', snapshot);
  }
  if (briefChanged) {
    writeFileSync(
      join(root, 'src/config/macroSnapshots/latestBrief.json'),
      `${JSON.stringify(brief, null, 2)}\n`,
      'utf8',
    );
    await mirrorToKv('latest-brief', brief);
  }
  console.log(`[sync] wrote snapshotChanged=${snapshotChanged} briefChanged=${briefChanged}`);
}

main().catch((err) => {
  console.error('[sync] failed', err);
  process.exit(1);
});
