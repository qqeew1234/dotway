export const AI_FALLBACK_CHAIN = [
  { provider: 'providerA', model: 'gemini-2.5-flash', timeoutMs: 8000 },
  { provider: 'providerA', model: 'gemini-2.5-flash-lite', timeoutMs: 8000 },
  { provider: 'providerB', model: 'gpt-4o-mini', timeoutMs: 8000 },
  { provider: 'providerB', model: 'gpt-4.1-nano', timeoutMs: 8000 },
] as const;

export type AiProvider = (typeof AI_FALLBACK_CHAIN)[number]['provider'];
export type ModelUsed =
  | 'providerA:primary'
  | 'providerA:secondary'
  | 'providerB:primary'
  | 'providerB:secondary'
  | 'rule_fallback';

export const BRIEF_LIMITS = {
  enHeadlineMax: 70,
  koHeadlineMax: 40,
  enFieldMax: 220,
  koFieldMax: 160,
} as const;
