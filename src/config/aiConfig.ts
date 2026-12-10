// Gemini free-tier chain. The three 20-RPD models are tried in order; on
// daily quota exhaustion the next model takes over (see briefService for
// the 429 classification: daily quota vs transient per-minute limit).
// The last step, Gemini 3.5 Flash Lite, has a 500-RPD budget and is the
// final fallback before the rule-based template brief.
export const AI_FALLBACK_CHAIN = [
  { provider: 'gemini', model: 'gemini-4-hydrogen', tag: 'gemini:hydrogen', timeoutMs: 120000, rpd: 20 },
  { provider: 'gemini', model: 'gemini-3.8-flash', tag: 'gemini:3.8-flash', timeoutMs: 60000, rpd: 20 },
  { provider: 'gemini', model: 'gemini-3.6-flash', tag: 'gemini:3.6-flash', timeoutMs: 60000, rpd: 20 },
  { provider: 'gemini', model: 'gemini-3.5-flash-lite', tag: 'gemini:3.5-flash-lite', timeoutMs: 60000, rpd: 500 },
] as const;

export type AiChainStep = (typeof AI_FALLBACK_CHAIN)[number];
export type AiProvider = (typeof AI_FALLBACK_CHAIN)[number]['provider'];

// Legacy OpenRouter/OpenAI tags are retained only so committed briefs
// written before the Gemini switch still parse. The chain above never
// generates them anymore.
export type ModelUsed =
  | 'gemini:hydrogen'
  | 'gemini:3.8-flash'
  | 'gemini:3.6-flash'
  | 'gemini:3.5-flash-lite'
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
