// Provider A models are free-tier and slow (queueing + reasoning), so each
// model gets a 5-minute budget before falling through to the next model.
export const AI_FALLBACK_CHAIN = [
  { provider: 'providerA', model: 'meta/muse-ember-1.1:free', timeoutMs: 300000 },
  { provider: 'providerA', model: 'nvidia/nemotron-3-ultra-550b-a55b:free', timeoutMs: 300000 },
  { provider: 'providerA', model: 'nvidia/nemotron-3.5-super-vl:free', timeoutMs: 300000 },
  { provider: 'providerA', model: 'openrouter/free', timeoutMs: 300000 },
  { provider: 'providerB', model: 'gpt-4o-mini', timeoutMs: 8000 },
  { provider: 'providerB', model: 'gpt-4.1-nano', timeoutMs: 8000 },
] as const;

export type AiProvider = (typeof AI_FALLBACK_CHAIN)[number]['provider'];
export type ModelUsed =
  | 'providerA:primary'
  | 'providerA:secondary'
  | 'providerA:tertiary'
  | 'providerA:quaternary'
  | 'providerB:primary'
  | 'providerB:secondary'
  | 'rule_fallback';

export const BRIEF_LIMITS = {
  enHeadlineMax: 70,
  koHeadlineMax: 40,
  enFieldMax: 220,
  koFieldMax: 160,
} as const;
