import { z } from 'zod';
import { AI_FALLBACK_CHAIN, BRIEF_LIMITS, type AiChainStep, type ModelUsed } from '../config/aiConfig';
import type { MacroSnapshot } from './macroFeedService';

export interface BriefCopy {
  headline: string;
  marketMove: string;
  verdictImpact: string;
  watchToday: string;
}

export interface MarketBrief {
  briefId: string;
  updatedAt: string;
  locales: { en: BriefCopy; ko: BriefCopy };
  modelUsed: ModelUsed;
}

const briefCopySchema = (headlineMax: number, fieldMax: number) =>
  z.object({
    headline: z.string().trim().min(1).max(headlineMax),
    marketMove: z.string().trim().min(1).max(fieldMax),
    verdictImpact: z.string().trim().min(1).max(fieldMax),
    watchToday: z.string().trim().min(1).max(fieldMax),
  });

export const marketBriefOutputSchema = z.object({
  en: briefCopySchema(BRIEF_LIMITS.enHeadlineMax, BRIEF_LIMITS.enFieldMax),
  ko: briefCopySchema(BRIEF_LIMITS.koHeadlineMax, BRIEF_LIMITS.koFieldMax),
});

// Legacy providerA/providerB tags stay parseable so briefs committed
// before the Gemini switch still validate; the chain never emits them.
const MODEL_USED_VALUES = [
  'gemini:hydrogen',
  'gemini:3.8-flash',
  'gemini:3.6-flash',
  'gemini:3.5-flash-lite',
  'providerA:primary',
  'providerA:secondary',
  'providerA:tertiary',
  'providerA:quaternary',
  'providerB:primary',
  'providerB:secondary',
  'rule_fallback',
] as const;

/** Full committed-file schema (wrapper + locales). Used to gate sync writes. */
export const marketBriefSchema = z.object({
  briefId: z.string().trim().min(1),
  updatedAt: z.string().trim().min(1),
  locales: marketBriefOutputSchema,
  modelUsed: z.enum(MODEL_USED_VALUES),
});

export function parseMarketBrief(value: unknown): MarketBrief {
  return marketBriefSchema.parse(value) as MarketBrief;
}

/** Content equality ignoring volatile timestamps (briefId/updatedAt). */
export function briefContentEqual(a: MarketBrief, b: MarketBrief): boolean {
  return a.modelUsed === b.modelUsed && JSON.stringify(a.locales) === JSON.stringify(b.locales);
}

export interface ProviderRequest {
  provider: string;
  model: string;
  snapshot: MacroSnapshot;
  promptInput: string;
  timeoutMs?: number;
}

export type ProviderClient = (request: ProviderRequest) => Promise<unknown>;

/** Gemini RPD quotas reset at midnight Pacific time; this is the quota date key. */
export function pacificQuotaDate(now: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Los_Angeles',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}

export type ProviderErrorKind = 'daily_quota' | 'transient_rate' | 'auth' | 'model_not_found' | 'timeout' | 'other';

function errorField(err: unknown, field: string): string | null {
  if (err && typeof err === 'object') {
    const value = (err as Record<string, unknown>)[field];
    if (typeof value === 'string' && value.length > 0) return value;
  }
  return null;
}

function errorRetryAfterMs(err: unknown): number | null {
  if (err && typeof err === 'object') {
    const value = (err as { retryAfterMs?: unknown }).retryAfterMs;
    if (typeof value === 'number' && Number.isFinite(value) && value >= 0) return value;
  }
  return null;
}

function errorStatus(err: unknown): number | null {
  if (err && typeof err === 'object') {
    const status = (err as { status?: unknown }).status;
    if (typeof status === 'number') return status;
  }
  const message = err instanceof Error ? err.message : String(err);
  const match = message.match(/\b(400|401|403|404|408|429|5\d\d)\b/);
  return match ? Number(match[1]) : null;
}

/**
 * Classify a provider failure into the fallback policy:
 * - `daily_quota`: RPD exhausted for the Pacific quota day. Do not retry
 *   the same model; mark it exhausted for the rest of the day and move on.
 * - `transient_rate`: per-minute/per-second limit (429) or 503. Retry the
 *   same model with exponential backoff before moving on.
 * - `auth`: bad/missing key — abort the whole provider chain.
 * - `model_not_found`: advance to the next model without marking quota.
 * - everything else (timeout, 5xx, schema invalid): advance, no retry.
 */
export function classifyProviderError(err: unknown): ProviderErrorKind {
  const message = err instanceof Error ? err.message : String(err);
  const name = err instanceof Error ? err.name : '';
  if (/provider timeout/i.test(message) || name === 'TimeoutError' || name === 'AbortError') return 'timeout';

  const status = errorStatus(err);
  const code = (errorField(err, 'errorCode') ?? errorField(err, 'code') ?? '').toLowerCase();
  const reason = (errorField(err, 'reason') ?? '').toUpperCase();
  const quotaId = errorField(err, 'quotaId') ?? '';
  const quotaMetric = errorField(err, 'quotaMetric') ?? '';

  if (
    status === 401 ||
    status === 403 ||
    code === 'authentication' ||
    code === 'permission_denied' ||
    code === 'api_key_invalid' ||
    reason === 'API_KEY_INVALID' ||
    reason === 'PERMISSION_DENIED'
  ) {
    return 'auth';
  }
  if (status === 404 || code === 'model_not_found' || code === 'not_found') return 'model_not_found';

  const dailySignal =
    code === 'quota_exceeded' ||
    /perday/i.test(quotaId) ||
    /perday|per_day|requests_per_day/i.test(quotaMetric) ||
    /\bper\s*day\b/i.test(message);
  if (status === 429 && dailySignal) return 'daily_quota';
  if (code === 'quota_exceeded') return 'daily_quota';

  if (
    status === 429 ||
    status === 408 ||
    status === 503 ||
    code === 'rate_limit_exceeded' ||
    code === 'too_many_requests' ||
    reason === 'RATE_LIMIT_EXCEEDED'
  ) {
    return 'transient_rate';
  }
  return 'other';
}

export interface BriefFallbackTemplates {
  en: BriefCopy;
  ko: BriefCopy;
}

export interface ProviderStepError {
  provider: string;
  model: string;
  status: number | null;
  classification: ProviderErrorKind;
  errorCode: string | null;
  message: string;
}

export interface GenerateBriefOptions {
  snapshot: MacroSnapshot;
  clients: Partial<Record<string, ProviderClient>>;
  fallbackTemplates: BriefFallbackTemplates;
  chain?: ReadonlyArray<AiChainStep>;
  now?: Date;
  /** Models already known to be RPD-exhausted for today's Pacific quota day. */
  exhaustedModels?: Iterable<string>;
  /** Persist a newly exhausted model (e.g. to KV) as soon as it is detected. */
  onQuotaExhausted?: (model: string) => void | Promise<void>;
  onStepError?: (error: ProviderStepError) => void;
  /** Injectable for tests; defaults to a real timer. */
  sleep?: (ms: number) => Promise<void>;
  /** Injectable for tests; defaults to Math.random. */
  random?: () => number;
}

const MAX_TRANSIENT_RETRIES = 2;
const TRANSIENT_BACKOFF_MS = [1000, 4000] as const;
// If the API asks us to wait longer than this, falling through to the
// next model (a different quota bucket) is faster than waiting.
const TRANSIENT_RETRY_AFTER_CAP_MS = 15000;

const defaultSleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

function fillTemplate(template: string, snapshot: MacroSnapshot): string {
  const values: Record<string, string> = {
    y2: snapshot.treasuryYields.y2.toFixed(2),
    y10: snapshot.treasuryYields.y10.toFixed(2),
    y20: snapshot.treasuryYields.y20.toFixed(2),
    ffr: snapshot.fedFunds.mid.toFixed(2),
    sp500: snapshot.marketIndices.sp500.toFixed(1),
    vix: snapshot.marketIndices.vix.toFixed(1),
  };
  let out = template;
  for (const [key, value] of Object.entries(values)) {
    out = out.split(`{${key}}`).join(value);
  }
  return out;
}

function truncate(value: string, max: number): string {
  return value.length <= max ? value : `${value.slice(0, Math.max(0, max - 1))}…`;
}

function fillCopy(template: BriefCopy, snapshot: MacroSnapshot, headlineMax: number, fieldMax: number): BriefCopy {
  return {
    headline: truncate(fillTemplate(template.headline, snapshot), headlineMax),
    marketMove: truncate(fillTemplate(template.marketMove, snapshot), fieldMax),
    verdictImpact: truncate(fillTemplate(template.verdictImpact, snapshot), fieldMax),
    watchToday: truncate(fillTemplate(template.watchToday, snapshot), fieldMax),
  };
}

export function buildRuleFallbackBrief(
  snapshot: MacroSnapshot,
  templates: BriefFallbackTemplates,
  now: Date = new Date(),
): MarketBrief {
  const stamp = now.toISOString();
  return {
    briefId: stamp.replace(/\.\d{3}Z$/, 'Z'),
    updatedAt: stamp,
    locales: {
      en: fillCopy(templates.en, snapshot, BRIEF_LIMITS.enHeadlineMax, BRIEF_LIMITS.enFieldMax),
      ko: fillCopy(templates.ko, snapshot, BRIEF_LIMITS.koHeadlineMax, BRIEF_LIMITS.koFieldMax),
    },
    modelUsed: 'rule_fallback',
  };
}

function withTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`provider timeout after ${timeoutMs}ms`)), timeoutMs);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (err: unknown) => {
        clearTimeout(timer);
        reject(err instanceof Error ? err : new Error(String(err)));
      },
    );
  });
}

export async function generateMarketBrief(options: GenerateBriefOptions): Promise<MarketBrief> {
  const chain = options.chain ?? AI_FALLBACK_CHAIN;
  const now = options.now ?? new Date();
  const promptInput = JSON.stringify(options.snapshot);
  const sleep = options.sleep ?? defaultSleep;
  const random = options.random ?? Math.random;
  const authFailedProviders = new Set<string>();
  // Models whose daily (Pacific) quota is exhausted: seeded from the
  // caller (persisted state) and grown when a quota_exceeded arrives.
  const exhausted = new Set<string>(options.exhaustedModels ?? []);
  const attemptsByModel = new Map<string, number>();

  for (const step of chain) {
    if (authFailedProviders.has(step.provider)) continue;
    if (exhausted.has(step.model)) continue;
    const client = options.clients[step.provider];
    if (!client) {
      authFailedProviders.add(step.provider);
      continue;
    }

    let transientRetries = 0;
    for (;;) {
      const attempts = attemptsByModel.get(step.model) ?? 0;
      if (attempts >= step.rpd) break;
      attemptsByModel.set(step.model, attempts + 1);
      try {
        const raw = await withTimeout(
          client({
            provider: step.provider,
            model: step.model,
            snapshot: options.snapshot,
            promptInput,
            timeoutMs: step.timeoutMs,
          }),
          step.timeoutMs,
        );
        const parsed = marketBriefOutputSchema.parse(raw);
        const stamp = now.toISOString();
        return {
          briefId: stamp.replace(/\.\d{3}Z$/, 'Z'),
          updatedAt: stamp,
          locales: { en: parsed.en, ko: parsed.ko },
          modelUsed: step.tag,
        };
      } catch (err) {
        const classification = classifyProviderError(err);
        options.onStepError?.({
          provider: step.provider,
          model: step.model,
          status: errorStatus(err),
          classification,
          errorCode: errorField(err, 'errorCode') ?? errorField(err, 'code'),
          message: err instanceof Error ? err.message : String(err),
        });

        if (classification === 'auth') {
          authFailedProviders.add(step.provider);
          break;
        }
        if (classification === 'daily_quota') {
          const newlyExhausted = !exhausted.has(step.model);
          exhausted.add(step.model);
          if (newlyExhausted && options.onQuotaExhausted) {
            try {
              await options.onQuotaExhausted(step.model);
            } catch {
              // Persistence is best-effort; the in-run set already applies.
            }
          }
          break;
        }
        if (classification === 'transient_rate' && transientRetries < MAX_TRANSIENT_RETRIES) {
          const retryAfterMs = errorRetryAfterMs(err);
          if (retryAfterMs != null && retryAfterMs > TRANSIENT_RETRY_AFTER_CAP_MS) break;
          const base = retryAfterMs ?? TRANSIENT_BACKOFF_MS[transientRetries];
          transientRetries += 1;
          await sleep(base + Math.floor(random() * 250));
          continue;
        }
        break;
      }
    }
  }

  return buildRuleFallbackBrief(options.snapshot, options.fallbackTemplates, now);
}
