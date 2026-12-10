import { describe, expect, it } from 'vitest';
import {
  createOpenAIClient,
  createOpenRouterClient,
  ProviderHttpError,
  resolveOpenRouterApiKey,
} from '../src/services/aiClients';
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

describe('resolveOpenRouterApiKey env alias (GitHub Actions empty-string regression)', () => {
  it('empty OPENROUTER_API_KEY falls through to PROVIDER_A_API_KEY', () => {
    expect(resolveOpenRouterApiKey({ OPENROUTER_API_KEY: '', PROVIDER_A_API_KEY: 'real-a-key' })).toBe('real-a-key');
  });
  it('OPENROUTER_API_KEY wins when both are set', () => {
    expect(resolveOpenRouterApiKey({ OPENROUTER_API_KEY: 'or-key', PROVIDER_A_API_KEY: 'a-key' })).toBe('or-key');
  });
  it('returns undefined when neither is configured', () => {
    expect(resolveOpenRouterApiKey({})).toBeUndefined();
    expect(resolveOpenRouterApiKey({ OPENROUTER_API_KEY: '', PROVIDER_A_API_KEY: '' })).toBeUndefined();
  });
});

describe('provider clients with mocked fetch (TC-11 transport)', () => {
  it('OpenRouter client posts to /api/v1/chat/completions with reasoning budget for muse models', async () => {
    let seenUrl = '';
    let seenBody: Record<string, unknown> = {};
    let seenHeaders: Record<string, string> = {};
    const fetchFn = (async (url: string, init?: RequestInit) => {
      seenUrl = String(url);
      seenBody = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
      seenHeaders = (init?.headers ?? {}) as Record<string, string>;
      return {
        ok: true,
        status: 200,
        json: async () => ({ choices: [{ message: { content: JSON.stringify(valid) } }] }),
      };
    }) as unknown as typeof fetch;
    const client = createOpenRouterClient({ apiKey: 'test-key', fetchFn });
    const out = await client({
      provider: 'providerA',
      model: 'meta/muse-ember-1.1:free',
      snapshot,
      promptInput: JSON.stringify(snapshot),
      timeoutMs: 20000,
    });
    expect(out).toEqual(valid);
    expect(seenUrl).toBe('https://openrouter.ai/api/v1/chat/completions');
    expect(seenHeaders.Authorization).toBe('Bearer test-key');
    expect(seenBody.model).toBe('meta/muse-ember-1.1:free');
    expect(seenBody.max_tokens).toBe(2000);
    expect(seenBody.reasoning).toEqual({ effort: 'medium' });
    expect(JSON.stringify(seenBody)).toContain('4.92');
  });

  it('OpenRouter client omits reasoning param for non-muse fallback models', async () => {
    let seenBody: Record<string, unknown> = {};
    const fetchFn = (async (_url: string, init?: RequestInit) => {
      seenBody = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
      return {
        ok: true,
        status: 200,
        json: async () => ({ choices: [{ message: { content: JSON.stringify(valid) } }] }),
      };
    }) as unknown as typeof fetch;
    const client = createOpenRouterClient({ apiKey: 'test-key', fetchFn });
    await client({
      provider: 'providerA',
      model: 'nvidia/nemotron-3-ultra-550b-a55b:free',
      snapshot,
      promptInput: '{}',
    });
    expect(seenBody.model).toBe('nvidia/nemotron-3-ultra-550b-a55b:free');
    expect(seenBody.reasoning).toBeUndefined();
  });

  it('OpenAI client parses chat completion JSON', async () => {
    const fetchFn = (async (_url: string, init?: RequestInit) => {
      expect(String((init?.headers as Record<string, string>)?.Authorization)).toBe('Bearer test-key');
      return {
        ok: true,
        status: 200,
        json: async () => ({ choices: [{ message: { content: JSON.stringify(valid) } }] }),
      };
    }) as unknown as typeof fetch;
    const client = createOpenAIClient({ apiKey: 'test-key', fetchFn });
    const out = await client({ provider: 'providerB', model: 'gpt-4o-mini', snapshot, promptInput: '{}' });
    expect(out).toEqual(valid);
  });

  it('HTTP errors preserve status so the fallback chain can short-circuit on 401', async () => {
    const fetchFn = (async () => ({ ok: false, status: 401, json: async () => ({}) })) as unknown as typeof fetch;
    const client = createOpenRouterClient({ apiKey: 'bad', fetchFn });
    await expect(
      client({ provider: 'providerA', model: 'meta/muse-ember-1.1:free', snapshot, promptInput: '{}' }),
    ).rejects.toMatchObject({ status: 401 });
    await expect(
      client({ provider: 'providerA', model: 'meta/muse-ember-1.1:free', snapshot, promptInput: '{}' }),
    ).rejects.toBeInstanceOf(ProviderHttpError);
  });
});
