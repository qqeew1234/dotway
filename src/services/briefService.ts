import { z } from 'zod';
import { AI_FALLBACK_CHAIN, BRIEF_LIMITS, type ModelUsed } from '../config/aiConfig';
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

/** Full committed-file schema (wrapper + locales). Used to gate sync writes. */
export const marketBriefSchema = z.object({
  briefId: z.string().trim().min(1),
  updatedAt: z.string().trim().min(1),
  locales: marketBriefOutputSchema,
  modelUsed: z.enum([
    'providerA:primary',
    'providerA:secondary',
    'providerA:tertiary',
    'providerA:quaternary',
    'providerB:primary',
    'providerB:secondary',
    'rule_fallback',
  ]),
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

export interface BriefFallbackTemplates {
  en: BriefCopy;
  ko: BriefCopy;
}

export interface ProviderStepError {
  provider: string;
  model: string;
  status: number | null;
  message: string;
}

export interface GenerateBriefOptions {
  snapshot: MacroSnapshot;
  clients: Partial<Record<string, ProviderClient>>;
  fallbackTemplates: BriefFallbackTemplates;
  chain?: typeof AI_FALLBACK_CHAIN;
  now?: Date;
  onStepError?: (error: ProviderStepError) => void;
}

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

function errorStatus(err: unknown): number | null {
  if (err && typeof err === 'object') {
    const status = (err as { status?: unknown }).status;
    if (typeof status === 'number') return status;
  }
  const message = err instanceof Error ? err.message : String(err);
  const match = message.match(/\b(401|403|429|5\d\d)\b/);
  return match ? Number(match[1]) : null;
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

function modelTag(provider: string, indexWithinProvider: number): ModelUsed {
  if (provider === 'providerA') {
    if (indexWithinProvider === 0) return 'providerA:primary';
    if (indexWithinProvider === 1) return 'providerA:secondary';
    if (indexWithinProvider === 2) return 'providerA:tertiary';
    return 'providerA:quaternary';
  }
  return indexWithinProvider === 0 ? 'providerB:primary' : 'providerB:secondary';
}

export async function generateMarketBrief(options: GenerateBriefOptions): Promise<MarketBrief> {
  const chain = options.chain ?? AI_FALLBACK_CHAIN;
  const now = options.now ?? new Date();
  const promptInput = JSON.stringify(options.snapshot);
  const seenPerProvider = new Map<string, number>();
  const authFailedProviders = new Set<string>();

  for (const step of chain) {
    if (authFailedProviders.has(step.provider)) continue;
    const client = options.clients[step.provider];
    const indexWithin = seenPerProvider.get(step.provider) ?? 0;
    seenPerProvider.set(step.provider, indexWithin + 1);

    if (!client) {
      authFailedProviders.add(step.provider);
      continue;
    }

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
        modelUsed: modelTag(step.provider, indexWithin),
      };
    } catch (err) {
      const status = errorStatus(err);
      if (status === 401 || status === 403) authFailedProviders.add(step.provider);
      options.onStepError?.({
        provider: step.provider,
        model: step.model,
        status,
        message: err instanceof Error ? err.message : String(err),
      });
      continue;
    }
  }

  return buildRuleFallbackBrief(options.snapshot, options.fallbackTemplates, now);
}
