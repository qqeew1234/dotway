import { BRIEF_LIMITS } from '../config/aiConfig';
import type { ProviderClient, ProviderRequest } from './briefService';

export interface ProviderErrorDetails {
  errorCode?: string | null;
  reason?: string | null;
  quotaId?: string | null;
  quotaMetric?: string | null;
  retryAfterMs?: number | null;
}

/**
 * HTTP failure from a provider. Beyond `status`, the parsed error-body
 * fields drive the briefService fallback policy: `errorCode` carries the
 * snake_case code (`quota_exceeded`, `rate_limit_exceeded`, …) when the
 * API returns one, `quotaId` distinguishes per-day quotas
 * (`…PerDay…`) from per-minute ones, and `retryAfterMs` comes from
 * RetryInfo `retryDelay` or the Retry-After header.
 */
export class ProviderHttpError extends Error {
  status: number;
  code: string | null;
  errorCode: string | null;
  reason: string | null;
  quotaId: string | null;
  quotaMetric: string | null;
  retryAfterMs: number | null;
  constructor(status: number, message?: string, details: ProviderErrorDetails = {}) {
    super(message ?? `HTTP ${status}`);
    this.name = 'ProviderHttpError';
    this.status = status;
    this.errorCode = details.errorCode ?? null;
    this.code = this.errorCode;
    this.reason = details.reason ?? null;
    this.quotaId = details.quotaId ?? null;
    this.quotaMetric = details.quotaMetric ?? null;
    this.retryAfterMs = details.retryAfterMs ?? null;
  }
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

// Gemini structured-output schema mirroring marketBriefOutputSchema.
// Length limits cannot be expressed here; the prompt states them and the
// downstream Zod schema enforces them.
const briefCopyGeminiSchema = {
  type: 'OBJECT',
  properties: {
    headline: { type: 'STRING' },
    marketMove: { type: 'STRING' },
    verdictImpact: { type: 'STRING' },
    watchToday: { type: 'STRING' },
  },
  required: ['headline', 'marketMove', 'verdictImpact', 'watchToday'],
} as const;

const BRIEF_RESPONSE_SCHEMA = {
  type: 'OBJECT',
  properties: {
    en: briefCopyGeminiSchema,
    ko: briefCopyGeminiSchema,
  },
  required: ['en', 'ko'],
} as const;

function parseRetryDelayMs(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return Math.round(value * 1000);
  if (typeof value === 'string') {
    const match = value.trim().match(/^([\d.]+)s$/);
    if (match) return Math.round(Number.parseFloat(match[1]) * 1000);
  }
  return null;
}

function parseRetryAfterHeaderMs(headers: unknown): number | null {
  try {
    const get = (headers as { get?: (name: string) => string | null } | null)?.get;
    const raw = typeof get === 'function' ? get.call(headers, 'Retry-After') : null;
    if (!raw) return null;
    const seconds = Number(raw);
    if (Number.isFinite(seconds)) return Math.round(seconds * 1000);
    const when = Date.parse(raw);
    return Number.isFinite(when) ? Math.max(0, when - Date.now()) : null;
  } catch {
    return null;
  }
}

interface ExtractedError {
  message: string | null;
  details: ProviderErrorDetails;
}

/**
 * Parse a Gemini error body. Handles both shapes:
 * - new snake_case codes: `{ error: { code: 'quota_exceeded', message } }`
 * - legacy google.rpc: `{ error: { code: 429, status: 'RESOURCE_EXHAUSTED',
 *   details: [{ '@type': '…/ErrorInfo', reason, metadata: { quotaId, quotaMetric } },
 *   { '@type': '…/RetryInfo', retryDelay: '32s' },
 *   { '@type': '…/QuotaFailure', violations: [...] }] } }`
 */
export function extractGeminiError(bodyText: string, headers?: unknown): ExtractedError {
  const details: ProviderErrorDetails = {
    errorCode: null,
    reason: null,
    quotaId: null,
    quotaMetric: null,
    retryAfterMs: parseRetryAfterHeaderMs(headers),
  };
  let message: string | null = null;
  try {
    const parsed = JSON.parse(bodyText) as Record<string, unknown>;
    const errObj = (parsed.error ?? parsed) as Record<string, unknown>;
    if (typeof errObj.code === 'string') details.errorCode = errObj.code;
    if (typeof errObj.message === 'string') message = errObj.message;
    if (typeof errObj.reason === 'string' && !details.reason) details.reason = errObj.reason;
    const list = Array.isArray(errObj.details) ? (errObj.details as Array<Record<string, unknown>>) : [];
    for (const item of list) {
      if (typeof item.reason === 'string' && !details.reason) details.reason = item.reason;
      const metadata = item.metadata as Record<string, unknown> | undefined;
      if (metadata) {
        if (typeof metadata.quotaId === 'string' && !details.quotaId) details.quotaId = metadata.quotaId;
        if (typeof metadata.quotaMetric === 'string' && !details.quotaMetric) {
          details.quotaMetric = metadata.quotaMetric;
        }
      }
      if (item.retryDelay !== undefined && details.retryAfterMs == null) {
        details.retryAfterMs = parseRetryDelayMs(item.retryDelay);
      }
      const violations = item.violations as Array<Record<string, unknown>> | undefined;
      if (Array.isArray(violations)) {
        for (const v of violations) {
          if (typeof v.quotaId === 'string' && !details.quotaId) details.quotaId = v.quotaId;
          if (typeof v.quotaMetric === 'string' && !details.quotaMetric) details.quotaMetric = v.quotaMetric;
          if (!details.quotaId && v.quotaDimensions && typeof v.quotaDimensions === 'object') {
            // Dimension values sometimes embed the quota id; keep scanning harmless.
          }
        }
      }
    }
  } catch {
    // Non-JSON body: status alone still drives classification downstream.
  }
  return { message, details };
}

interface GeminiResponseJson {
  candidates?: Array<{
    finishReason?: string;
    content?: { parts?: Array<{ text?: string }> };
  }>;
}

export interface GeminiClientOptions {
  apiKey: string;
  fetchFn?: typeof fetch;
  baseURL?: string;
}

/**
 * Provider: Google Gemini (native REST `generateContent`).
 * Used with the model chain in config/aiConfig.ts:
 * gemini-4-hydrogen (20 RPD) → gemini-3.8-flash (20 RPD) →
 * gemini-3.6-flash (20 RPD) → gemini-3.5-flash-lite (500 RPD).
 */
export function createGeminiClient(options: GeminiClientOptions): ProviderClient {
  const fetchFn = options.fetchFn ?? fetch;
  const baseURL = (options.baseURL ?? 'https://generativelanguage.googleapis.com/v1beta').replace(/\/$/, '');
  return async (request: ProviderRequest) => {
    const url = `${baseURL}/models/${encodeURIComponent(request.model)}:generateContent`;
    const res = await fetchFn(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': options.apiKey,
      },
      body: JSON.stringify({
        contents: [{ parts: [{ text: buildPrompt(request) }] }],
        generationConfig: {
          temperature: 0.2,
          // Thinking models share the output budget with visible text;
          // the brief JSON needs only a few hundred tokens, so leave
          // generous headroom for thinking tokens.
          maxOutputTokens: 8192,
          responseMimeType: 'application/json',
          responseSchema: BRIEF_RESPONSE_SCHEMA,
        },
      }),
      signal: timeoutSignal(request.timeoutMs),
    });
    if (!res.ok) {
      let bodyText = '';
      try {
        bodyText = typeof res.text === 'function' ? await res.text() : JSON.stringify(await res.json());
      } catch {
        bodyText = '';
      }
      const { message, details } = extractGeminiError(bodyText, res.headers);
      const suffix = message ? `: ${message.slice(0, 200)}` : '';
      throw new ProviderHttpError(res.status, `Gemini HTTP ${res.status}${suffix}`, details);
    }
    const json = (await res.json()) as GeminiResponseJson;
    const candidate = json.candidates?.[0];
    const text = (candidate?.content?.parts ?? []).map((part) => part.text ?? '').join('');
    if (candidate?.finishReason === 'MAX_TOKENS') {
      throw new Error('Gemini finishReason MAX_TOKENS (truncated output)');
    }
    return parseJsonText(text);
  };
}
