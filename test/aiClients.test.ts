import { describe, expect, it } from 'vitest';
import { createGeminiClient, createOpenAIClient, ProviderHttpError } from '../src/services/aiClients';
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

describe('provider clients with mocked fetch (TC-11 transport)', () => {
  it('Gemini client parses structured JSON and sends JSON mime type', async () => {
    let seenUrl = '';
    let seenBody = '';
    const fetchFn = (async (url: string, init?: RequestInit) => {
      seenUrl = String(url);
      seenBody = String(init?.body ?? '');
      return {
        ok: true,
        status: 200,
        json: async () => ({
          candidates: [{ content: { parts: [{ text: JSON.stringify(valid) }] } }],
        }),
      };
    }) as unknown as typeof fetch;
    const client = createGeminiClient({ apiKey: 'test-key', fetchFn });
    const out = await client({ provider: 'providerA', model: 'gemini-2.5-flash', snapshot, promptInput: JSON.stringify(snapshot) });
    expect(out).toEqual(valid);
    expect(seenUrl).toContain('gemini-2.5-flash:generateContent');
    expect(seenBody).toContain('responseMimeType');
    expect(seenBody).toContain('4.92');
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
    const client = createGeminiClient({ apiKey: 'bad', fetchFn });
    await expect(
      client({ provider: 'providerA', model: 'gemini-2.5-flash', snapshot, promptInput: '{}' }),
    ).rejects.toMatchObject({ status: 401 });
    await expect(
      client({ provider: 'providerA', model: 'gemini-2.5-flash', snapshot, promptInput: '{}' }),
    ).rejects.toBeInstanceOf(ProviderHttpError);
  });
});
