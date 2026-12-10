import { describe, expect, it, vi } from 'vitest';
import {
  classifyProviderError,
  generateMarketBrief,
  pacificQuotaDate,
  type ProviderClient,
} from '../src/services/briefService';
import type { MacroSnapshot } from '../src/services/macroFeedService';

const snapshot: MacroSnapshot = {
  asOfDate: '2026-12-10',
  fedFunds: { lower: 4.0, upper: 4.25, mid: 4.125 },
  dotPlot: { y2026: 4.125, y2027: 4.625, y2028: 4.125, y2029: 3.6, longerRun: 3.4 },
  treasuryYields: { y2: 4.78, y10: 4.92, y20: 5.35 },
  marketIndices: { sp500: 6845.2, vix: 16.4 },
  macro: { pce2026: 3.7, corePce2026: 3.3, pce2027: 2.4, corePce2027: 2.7, gdp2026: 2.9, gdp2027: 2.5 },
  sourceStatus: 'live',
};

const validOutput = {
  en: { headline: 'Yields steady', marketMove: '10Y 4.92%', verdictImpact: 'Verdict unchanged', watchToday: 'Fed speakers' },
  ko: { headline: '금리 안정', marketMove: '10년물 4.92%', verdictImpact: '판정 유지', watchToday: '연준 발언' },
};

const templates = {
  en: {
    headline: 'Yields {y10}% (10Y) · Fed funds {ffr}% — DotWay verdict unchanged',
    marketMove: '2Y {y2}% · 10Y {y10}% · 20Y {y20}% · S&P 500 {sp500} · VIX {vix}.',
    verdictImpact: 'Official Dot Plot path still drives the allocation.',
    watchToday: 'Watch Fed speakers.',
  },
  ko: {
    headline: '10년물 {y10}% · 기준금리 {ffr}% — DotWay 판정 유지',
    marketMove: '2년물 {y2}% · 10년물 {y10}% · 20년물 {y20}% · S&P 500 {sp500} · VIX {vix}.',
    verdictImpact: '공식 점도표 경로가 배분을 계속 결정합니다.',
    watchToday: '연준 인사 발언을 확인하세요.',
  },
};

interface HttpErrorExtra {
  errorCode?: string;
  reason?: string;
  quotaId?: string;
  quotaMetric?: string;
  retryAfterMs?: number;
}

function httpError(status: number, extra: HttpErrorExtra = {}): Error {
  const err = new Error(`HTTP ${status}`);
  Object.assign(err, { status, ...extra });
  return err;
}

const noSleep = async () => {};
const zeroRandom = () => 0;

function briefOptions(overrides: Partial<Parameters<typeof generateMarketBrief>[0]> = {}) {
  return {
    snapshot,
    clients: {},
    fallbackTemplates: templates,
    sleep: noSleep,
    random: zeroRandom,
    ...overrides,
  };
}

describe('TC-11 gemini fallback chain + 429 classification', () => {
  it('daily quota_exceeded on Hydrogen: no same-model retry, immediate fallthrough, exhaustion reported', async () => {
    const client: ProviderClient = vi.fn(async ({ model }) => {
      if (model === 'gemini-4-hydrogen') {
        throw httpError(429, { errorCode: 'quota_exceeded' });
      }
      return validOutput;
    });
    const onQuotaExhausted = vi.fn(async () => {});
    const brief = await generateMarketBrief(
      briefOptions({ clients: { gemini: client }, onQuotaExhausted }),
    );
    expect(brief.modelUsed).toBe('gemini:3.8-flash');
    const hydrogenCalls = (client as ReturnType<typeof vi.fn>).mock.calls.filter(
      (call) => call[0].model === 'gemini-4-hydrogen',
    );
    expect(hydrogenCalls).toHaveLength(1);
    expect(onQuotaExhausted).toHaveBeenCalledTimes(1);
    expect(onQuotaExhausted).toHaveBeenCalledWith('gemini-4-hydrogen');
  });

  it('legacy PerDay quotaId also classifies as daily quota (no retry)', async () => {
    const client: ProviderClient = vi.fn(async ({ model }) => {
      if (model === 'gemini-4-hydrogen') {
        throw httpError(429, {
          reason: 'RATE_LIMIT_EXCEEDED',
          quotaId: 'GenerateRequestsPerDayPerProjectPerModel-FreeTier',
          retryAfterMs: 32000,
        });
      }
      return validOutput;
    });
    const brief = await generateMarketBrief(briefOptions({ clients: { gemini: client } }));
    expect(brief.modelUsed).toBe('gemini:3.8-flash');
    const hydrogenCalls = (client as ReturnType<typeof vi.fn>).mock.calls.filter(
      (call) => call[0].model === 'gemini-4-hydrogen',
    );
    expect(hydrogenCalls).toHaveLength(1);
  });

  it('transient per-minute 429 retries the same model with backoff, then succeeds as primary', async () => {
    let hydrogenAttempts = 0;
    const sleep = vi.fn(async (_ms: number) => {});
    const client: ProviderClient = vi.fn(async ({ model }) => {
      if (model === 'gemini-4-hydrogen') {
        hydrogenAttempts += 1;
        if (hydrogenAttempts < 3) throw httpError(429, { errorCode: 'rate_limit_exceeded' });
      }
      return validOutput;
    });
    const brief = await generateMarketBrief(briefOptions({ clients: { gemini: client }, sleep }));
    expect(brief.modelUsed).toBe('gemini:hydrogen');
    expect(hydrogenAttempts).toBe(3);
    expect(sleep).toHaveBeenCalledTimes(2);
    expect(sleep.mock.calls.map((c) => c[0])).toEqual([1000, 4000]);
  });

  it('transient 429 retries exhausted -> falls through to next model without quota marking', async () => {
    const onQuotaExhausted = vi.fn(async () => {});
    const client: ProviderClient = vi.fn(async ({ model }) => {
      if (model === 'gemini-4-hydrogen') throw httpError(429, { errorCode: 'too_many_requests' });
      return validOutput;
    });
    const brief = await generateMarketBrief(briefOptions({ clients: { gemini: client }, onQuotaExhausted }));
    expect(brief.modelUsed).toBe('gemini:3.8-flash');
    const hydrogenCalls = (client as ReturnType<typeof vi.fn>).mock.calls.filter(
      (call) => call[0].model === 'gemini-4-hydrogen',
    );
    expect(hydrogenCalls).toHaveLength(3); // 1 initial + 2 retries
    expect(onQuotaExhausted).not.toHaveBeenCalled();
  });

  it('long retryAfter (> cap) falls through immediately instead of waiting', async () => {
    const sleep = vi.fn(async (_ms: number) => {});
    const client: ProviderClient = vi.fn(async ({ model }) => {
      if (model === 'gemini-4-hydrogen') throw httpError(429, { errorCode: 'rate_limit_exceeded', retryAfterMs: 60000 });
      return validOutput;
    });
    const brief = await generateMarketBrief(briefOptions({ clients: { gemini: client }, sleep }));
    expect(brief.modelUsed).toBe('gemini:3.8-flash');
    expect(sleep).not.toHaveBeenCalled();
  });

  it('models pre-marked exhausted for today are skipped without any API call', async () => {
    const client: ProviderClient = vi.fn(async () => validOutput);
    const brief = await generateMarketBrief(
      briefOptions({
        clients: { gemini: client },
        exhaustedModels: new Set(['gemini-4-hydrogen', 'gemini-3.8-flash']),
      }),
    );
    expect(brief.modelUsed).toBe('gemini:3.6-flash');
    const calledModels = (client as ReturnType<typeof vi.fn>).mock.calls.map((call) => call[0].model);
    expect(calledModels).toEqual(['gemini-3.6-flash']);
  });

  it('401 auth failure aborts the whole gemini chain to rule_fallback (single call)', async () => {
    const client: ProviderClient = vi.fn(async () => {
      throw httpError(401);
    });
    const brief = await generateMarketBrief(briefOptions({ clients: { gemini: client } }));
    expect(brief.modelUsed).toBe('rule_fallback');
    expect(client).toHaveBeenCalledTimes(1);
  });

  it('404 model_not_found advances to the next model without retry or quota marking', async () => {
    const onQuotaExhausted = vi.fn(async () => {});
    const client: ProviderClient = vi.fn(async ({ model }) => {
      if (model === 'gemini-4-hydrogen') throw httpError(404, { errorCode: 'model_not_found' });
      return validOutput;
    });
    const brief = await generateMarketBrief(briefOptions({ clients: { gemini: client }, onQuotaExhausted }));
    expect(brief.modelUsed).toBe('gemini:3.8-flash');
    expect(onQuotaExhausted).not.toHaveBeenCalled();
  });

  it('schema-invalid output advances to the next model', async () => {
    const client: ProviderClient = vi.fn(async ({ model }) =>
      model === 'gemini-4-hydrogen' ? { en: { headline: '' }, ko: {} } : validOutput,
    );
    const brief = await generateMarketBrief(briefOptions({ clients: { gemini: client } }));
    expect(brief.modelUsed).toBe('gemini:3.8-flash');
  });

  it('last fallback 3.5 Flash Lite is reached when the three 20-RPD models are exhausted', async () => {
    const client: ProviderClient = vi.fn(async ({ model }) => {
      if (model === 'gemini-3.5-flash-lite') return validOutput;
      throw httpError(429, { errorCode: 'quota_exceeded' });
    });
    const brief = await generateMarketBrief(briefOptions({ clients: { gemini: client } }));
    expect(brief.modelUsed).toBe('gemini:3.5-flash-lite');
  });

  it('all models failing returns rule_fallback with both locales valid', async () => {
    const failing: ProviderClient = vi.fn(async () => {
      throw httpError(500);
    });
    const brief = await generateMarketBrief(briefOptions({ clients: { gemini: failing } }));
    expect(brief.modelUsed).toBe('rule_fallback');
    expect(brief.locales.en.headline.length).toBeLessThanOrEqual(70);
    expect(brief.locales.ko.headline.length).toBeLessThanOrEqual(40);
    expect(brief.locales.en.marketMove).toContain('4.92%');
    expect(brief.locales.ko.marketMove).toContain('5.35%');
  });

  it('missing clients (no API key) still produce a valid rule fallback', async () => {
    const brief = await generateMarketBrief(briefOptions({ clients: {} }));
    expect(brief.modelUsed).toBe('rule_fallback');
    expect(brief.locales.ko.verdictImpact.length).toBeGreaterThan(0);
  });
});

describe('classifyProviderError', () => {
  it('maps the three 429 codes', () => {
    expect(classifyProviderError(httpError(429, { errorCode: 'quota_exceeded' }))).toBe('daily_quota');
    expect(classifyProviderError(httpError(429, { errorCode: 'rate_limit_exceeded' }))).toBe('transient_rate');
    expect(classifyProviderError(httpError(429, { errorCode: 'too_many_requests' }))).toBe('transient_rate');
    expect(classifyProviderError(httpError(503))).toBe('transient_rate');
    expect(classifyProviderError(httpError(401))).toBe('auth');
    expect(classifyProviderError(httpError(404))).toBe('model_not_found');
    expect(classifyProviderError(new Error('provider timeout after 60000ms'))).toBe('timeout');
    expect(classifyProviderError(httpError(500))).toBe('other');
  });
});

describe('pacificQuotaDate (RPD resets at midnight Pacific)', () => {
  it('keys the quota day by America/Los_Angeles date', () => {
    // 2026-12-11T07:00Z = Dec 10 23:00 PST -> still Dec 10 quota day
    expect(pacificQuotaDate(new Date('2026-12-11T07:00:00Z'))).toBe('2026-12-10');
    // 2026-12-11T08:00Z = Dec 11 00:00 PST -> reset
    expect(pacificQuotaDate(new Date('2026-12-11T08:00:00Z'))).toBe('2026-12-11');
    // Summer PDT (UTC-7): 2026-07-02T06:00Z = Jul 1 23:00 PDT
    expect(pacificQuotaDate(new Date('2026-07-02T06:00:00Z'))).toBe('2026-07-01');
    expect(pacificQuotaDate(new Date('2026-07-02T07:00:00Z'))).toBe('2026-07-02');
  });
});
