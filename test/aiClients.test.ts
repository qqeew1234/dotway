import { describe, expect, it } from 'vitest';
import { createGeminiClient, extractGeminiError, ProviderHttpError } from '../src/services/aiClients';
import type { MacroSnapshot } from '../src/services/macroFeedService';

const snapshot: MacroSnapshot = {
  asOfDate: '2026-12-10',
  fedFunds: { lower: 4, upper: 4.25, mid: 4.125 },
  dotPlot: { y2026: 4.125, y2027: 4.625, y2028: 4.125, y2029: 3.6, longerRun: 3.4 },
  treasuryYields: { y2: 4.78, y10: 4.92, y20: 5.35 },
  marketIndices: { sp500: 6845.2, vix: 16.4 },
  macro: { pce2026: 3.7, corePce2026: 3.3, pce2027: 2.4, corePce2027: 2.7, gdp2026: 2.9, gdp2027: 2.5 },
  sourceStatus: 'live',
};

const valid = {
  en: { headline: 'H', marketMove: 'M', verdictImpact: 'V', watchToday: 'W' },
  ko: { headline: '제목', marketMove: '움직임', verdictImpact: '판정', watchToday: '주목' },
};

function mockResponse(body: unknown, init: { ok?: boolean; status?: number; textBody?: string } = {}) {
  const textBody = init.textBody ?? JSON.stringify(body);
  return {
    ok: init.ok ?? true,
    status: init.status ?? 200,
    text: async () => textBody,
    json: async () => body,
    headers: { get: (_name: string) => null },
  };
}

describe('gemini client with mocked fetch', () => {
  it('posts to v1beta models/{model}:generateContent with x-goog-api-key and JSON schema', async () => {
    let seenUrl = '';
    let seenBody: Record<string, unknown> = {};
    let seenHeaders: Record<string, string> = {};
    const fetchFn = (async (url: string, init?: RequestInit) => {
      seenUrl = String(url);
      seenBody = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
      seenHeaders = (init?.headers ?? {}) as Record<string, string>;
      return mockResponse({
        candidates: [
          {
            finishReason: 'STOP',
            content: { parts: [{ text: JSON.stringify(valid) }] },
          },
        ],
      });
    }) as unknown as typeof fetch;
    const client = createGeminiClient({ apiKey: 'gemini-test-key', fetchFn });
    const out = await client({
      provider: 'gemini',
      model: 'gemini-4-hydrogen',
      snapshot,
      promptInput: JSON.stringify(snapshot),
      timeoutMs: 20000,
    });
    expect(out).toEqual(valid);
    expect(seenUrl).toBe('https://generativelanguage.googleapis.com/v1beta/models/gemini-4-hydrogen:generateContent');
    expect(seenHeaders['x-goog-api-key']).toBe('gemini-test-key');
    const genConfig = seenBody.generationConfig as Record<string, unknown>;
    expect(genConfig.responseMimeType).toBe('application/json');
    expect(genConfig.maxOutputTokens).toBe(8192);
    expect(genConfig.responseSchema).toMatchObject({
      type: 'OBJECT',
      properties: { en: { type: 'OBJECT' }, ko: { type: 'OBJECT' } },
    });
    expect(JSON.stringify(seenBody)).toContain('4.92');
  });

  it('legacy RESOURCE_EXHAUSTED body: quotaId/reason/retryDelay preserved for classification', async () => {
    const body = {
      error: {
        code: 429,
        message: 'You exceeded your current quota, please check your plan and billing details.',
        status: 'RESOURCE_EXHAUSTED',
        details: [
          {
            '@type': 'type.googleapis.com/google.rpc.ErrorInfo',
            reason: 'RATE_LIMIT_EXCEEDED',
            metadata: {
              quotaMetric: 'generativelanguage.googleapis.com/generate_content_free_tier_requests',
              quotaId: 'GenerateRequestsPerDayPerProjectPerModel-FreeTier',
            },
          },
          { '@type': 'type.googleapis.com/google.rpc.RetryInfo', retryDelay: '32s' },
        ],
      },
    };
    const fetchFn = (async () => mockResponse(body, { ok: false, status: 429 })) as unknown as typeof fetch;
    const client = createGeminiClient({ apiKey: 'bad', fetchFn });
    await expect(
      client({ provider: 'gemini', model: 'gemini-4-hydrogen', snapshot, promptInput: '{}' }),
    ).rejects.toMatchObject({
      status: 429,
      reason: 'RATE_LIMIT_EXCEEDED',
      quotaId: 'GenerateRequestsPerDayPerProjectPerModel-FreeTier',
      retryAfterMs: 32000,
    });
    await expect(
      client({ provider: 'gemini', model: 'gemini-4-hydrogen', snapshot, promptInput: '{}' }),
    ).rejects.toBeInstanceOf(ProviderHttpError);
  });

  it('snake_case quota_exceeded body surfaces errorCode', async () => {
    const body = { error: { code: 'quota_exceeded', message: 'Daily quota exceeded for this model.' } };
    const fetchFn = (async () => mockResponse(body, { ok: false, status: 429 })) as unknown as typeof fetch;
    const client = createGeminiClient({ apiKey: 'k', fetchFn });
    await expect(
      client({ provider: 'gemini', model: 'gemini-3.8-flash', snapshot, promptInput: '{}' }),
    ).rejects.toMatchObject({ status: 429, errorCode: 'quota_exceeded', code: 'quota_exceeded' });
  });

  it('HTTP 401 preserves status so the chain can abort on auth failure', async () => {
    const fetchFn = (async () =>
      mockResponse({ error: { code: 'API_KEY_INVALID', message: 'API key not valid.' } }, { ok: false, status: 401 })) as unknown as typeof fetch;
    const client = createGeminiClient({ apiKey: 'bad', fetchFn });
    await expect(
      client({ provider: 'gemini', model: 'gemini-4-hydrogen', snapshot, promptInput: '{}' }),
    ).rejects.toMatchObject({ status: 401 });
  });

  it('extractGeminiError tolerates non-JSON bodies', () => {
    const out = extractGeminiError('not json at all');
    expect(out.details.errorCode).toBeNull();
    expect(out.details.retryAfterMs).toBeNull();
    expect(out.message).toBeNull();
  });
});
