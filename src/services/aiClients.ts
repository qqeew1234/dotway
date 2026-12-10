import { BRIEF_LIMITS } from '../config/aiConfig';
import type { ProviderClient, ProviderRequest } from './briefService';

export class ProviderHttpError extends Error {
  status: number;
  constructor(status: number, message?: string) {
    super(message ?? `HTTP ${status}`);
    this.name = 'ProviderHttpError';
    this.status = status;
  }
}

/**
 * Resolve the OpenRouter key from env. GitHub Actions injects unset
 * secrets as empty strings, so `??` is not enough — empty string must
 * fall through to the PROVIDER_A_API_KEY alias.
 */
export function resolveOpenRouterApiKey(
  env: Record<string, string | undefined>,
): string | undefined {
  return env.OPENROUTER_API_KEY || env.PROVIDER_A_API_KEY || undefined;
}

function buildPrompt(request: ProviderRequest): string {
  return [
    'You are a financial market brief writer for DotWay.',
    'Use ONLY the macro snapshot JSON provided. Do not invent numbers, dates, or events.',
    'Return a single JSON object with keys "en" and "ko".',
    'Each locale must have string fields: headline, marketMove, verdictImpact, watchToday.',
    `Length limits: en.headline <= ${BRIEF_LIMITS.enHeadlineMax} chars, ko.headline <= ${BRIEF_LIMITS.koHeadlineMax} chars, other fields one line each.`,
    'Do not change any allocation numbers; only describe the market context.',
    'Snapshot:',
    request.promptInput,
  ].join('\n');
}

function parseJsonText(text: string): unknown {
  const trimmed = text.trim();
  const start = trimmed.indexOf('{');
  const end = trimmed.lastIndexOf('}');
  if (start === -1 || end === -1 || end < start) throw new Error('provider response contained no JSON object');
  return JSON.parse(trimmed.slice(start, end + 1)) as unknown;
}

function timeoutSignal(timeoutMs?: number): AbortSignal | undefined {
  const ms = timeoutMs && timeoutMs > 0 ? timeoutMs : 8000;
  if (typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function') {
    return AbortSignal.timeout(ms);
  }
  return undefined;
}

interface ChatCompletionJson {
  choices?: Array<{ message?: { content?: string | null } }>;
}

function buildChatBody(request: ProviderRequest, extra: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    model: request.model,
    temperature: 0.2,
    max_tokens: 2000,
    response_format: { type: 'json_object' },
    messages: [
      { role: 'system', content: 'Return only JSON matching the requested brief schema.' },
      { role: 'user', content: buildPrompt(request) },
    ],
    ...extra,
  };
}

async function postChatCompletion(
  url: string,
  apiKey: string,
  body: Record<string, unknown>,
  timeoutMs: number | undefined,
  fetchFn: typeof fetch,
  providerLabel: string,
  extraHeaders: Record<string, string> = {},
): Promise<unknown> {
  const res = await fetchFn(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
      ...extraHeaders,
    },
    body: JSON.stringify(body),
    signal: timeoutSignal(timeoutMs),
  });
  if (!res.ok) throw new ProviderHttpError(res.status, `${providerLabel} HTTP ${res.status}`);
  const json = (await res.json()) as ChatCompletionJson;
  const text = json.choices?.[0]?.message?.content ?? '';
  return parseJsonText(text);
}

export interface OpenRouterClientOptions {
  apiKey: string;
  fetchFn?: typeof fetch;
  baseURL?: string;
}

/**
 * Provider A: OpenRouter (OpenAI-compatible endpoint).
 * Used with the model chain in config/aiConfig.ts:
 * meta/muse-ember-1.1:free → nvidia/nemotron-3-ultra-550b-a55b:free →
 * nvidia/nemotron-3.5-super-vl:free → openrouter/free
 */
export function createOpenRouterClient(options: OpenRouterClientOptions): ProviderClient {
  const fetchFn = options.fetchFn ?? fetch;
  const baseURL = (options.baseURL ?? 'https://openrouter.ai/api/v1').replace(/\/$/, '');
  return async (request: ProviderRequest) => {
    const extra: Record<string, unknown> = {};
    // Reasoning models share the output budget with visible text; the
    // OpenRouter cookbook reserves max_tokens>=2000 and medium effort.
    if (request.model.startsWith('meta/muse')) {
      extra.reasoning = { effort: 'medium' };
    }
    return postChatCompletion(
      `${baseURL}/chat/completions`,
      options.apiKey,
      buildChatBody(request, extra),
      request.timeoutMs,
      fetchFn,
      'OpenRouter',
      { 'X-Title': 'DotWay' },
    );
  };
}

export interface OpenAIClientOptions {
  apiKey: string;
  fetchFn?: typeof fetch;
}

export function createOpenAIClient(options: OpenAIClientOptions): ProviderClient {
  const fetchFn = options.fetchFn ?? fetch;
  return async (request: ProviderRequest) =>
    postChatCompletion(
      'https://api.openai.com/v1/chat/completions',
      options.apiKey,
      buildChatBody(request),
      request.timeoutMs,
      fetchFn,
      'OpenAI',
    );
}
