import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fetchMacroSnapshot, type MacroSnapshot } from '../src/services/macroFeedService';
import { generateMarketBrief, type ProviderClient } from '../src/services/briefService';
import { createOpenAIClient, createOpenRouterClient, resolveOpenRouterApiKey } from '../src/services/aiClients';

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

async function mirrorToKv(key: string, value: unknown): Promise<void> {
  const token = process.env.CLOUDFLARE_API_TOKEN;
  const accountId = process.env.CLOUDFLARE_ACCOUNT_ID;
  const namespaceId = process.env.CF_KV_NAMESPACE_ID;
  if (!token || !accountId || !namespaceId || dryRun) {
    console.log(`[sync] KV mirror skipped for ${key} (missing token/account/namespace or dry-run)`);
    return;
  }
  try {
    const res = await fetch(
      `https://api.cloudflare.com/client/v4/accounts/${accountId}/storage/kv/namespaces/${namespaceId}/values/${encodeURIComponent(key)}`,
      {
        method: 'PUT',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'text/plain',
        },
        body: JSON.stringify(value),
      },
    );
    console.log(`[sync] KV mirror ${key}: HTTP ${res.status}`);
  } catch (err) {
    console.log(`[sync] KV mirror ${key} failed (non-fatal): ${err instanceof Error ? err.message : String(err)}`);
  }
}

async function main(): Promise<void> {
  const fallback = readJson<MacroSnapshot>('src/config/macroSnapshots/latest.json');
  const en = readJson<LocaleDictShape>('src/i18n/locales/en.json');
  const ko = readJson<LocaleDictShape>('src/i18n/locales/ko.json');

  const asOfDate = new Date().toISOString().slice(0, 10);
  const snapshot = await fetchMacroSnapshot({
    apiKey: process.env.FRED_API_KEY,
    fallback,
    asOfDate,
  });

  const clients: Partial<Record<string, ProviderClient>> = {};
  const openRouterApiKey = resolveOpenRouterApiKey(process.env);
  if (openRouterApiKey) {
    clients.providerA = createOpenRouterClient({ apiKey: openRouterApiKey });
  }
  if (process.env.PROVIDER_B_API_KEY) {
    clients.providerB = createOpenAIClient({ apiKey: process.env.PROVIDER_B_API_KEY });
  }

  console.log(
    `[sync] provider clients: providerA(OpenRouter)=${clients.providerA ? 'configured' : 'missing'} providerB(OpenAI)=${clients.providerB ? 'configured' : 'missing'}`,
  );

  const brief = await generateMarketBrief({
    snapshot,
    clients,
    fallbackTemplates: { en: en.briefFallback, ko: ko.briefFallback },
    onStepError: (error) => {
      const status = error.status != null ? `HTTP ${error.status}` : error.message;
      console.log(`[sync] provider step failed: ${error.provider}/${error.model} (${status})`);
    },
  });

  console.log(`[sync] macro sourceStatus=${snapshot.sourceStatus} asOf=${snapshot.asOfDate}`);
  console.log(`[sync] brief modelUsed=${brief.modelUsed} briefId=${brief.briefId}`);

  if (dryRun) {
    console.log('[sync] dry-run: files not written');
    console.log(JSON.stringify({ snapshot, brief }, null, 2));
    return;
  }

  writeFileSync(
    join(root, 'src/config/macroSnapshots/latest.json'),
    `${JSON.stringify(snapshot, null, 2)}\n`,
    'utf8',
  );
  writeFileSync(
    join(root, 'src/config/macroSnapshots/latestBrief.json'),
    `${JSON.stringify(brief, null, 2)}\n`,
    'utf8',
  );
  await mirrorToKv('latest-macro', snapshot);
  await mirrorToKv('latest-brief', brief);
  console.log('[sync] wrote src/config/macroSnapshots/latest.json + latestBrief.json');
}

main().catch((err) => {
  console.error('[sync] failed', err);
  process.exit(1);
});
