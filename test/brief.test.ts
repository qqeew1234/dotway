import { describe, expect, it, vi } from 'vitest';
import { generateMarketBrief, type ProviderClient } from '../src/services/briefService';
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

function httpError(status: number): Error {
  const err = new Error(`HTTP ${status}`);
  (err as Error & { status?: number }).status = status;
  return err;
}

describe('TC-11 provider fallback chain', () => {
  it('429 on primary falls back to same-provider secondary', async () => {
    const clientA: ProviderClient = vi.fn(async ({ model }) => {
      if (model === 'meta/muse-ember-1.1:free') throw httpError(429);
      return validOutput;
    });
    const brief = await generateMarketBrief({ snapshot, clients: { providerA: clientA }, fallbackTemplates: templates });
    expect(brief.modelUsed).toBe('providerA:secondary');
  });

  it('429 on primary and secondary falls back to tertiary (nemotron VL)', async () => {
    const clientA: ProviderClient = vi.fn(async ({ model }) => {
      if (model === 'nvidia/nemotron-3.5-super-vl:free') return validOutput;
      throw httpError(429);
    });
    const brief = await generateMarketBrief({ snapshot, clients: { providerA: clientA }, fallbackTemplates: templates });
    expect(brief.modelUsed).toBe('providerA:tertiary');
  });

  it('401 on provider A skips its secondary and goes straight to provider B', async () => {
    const clientA: ProviderClient = vi.fn(async () => {
      throw httpError(401);
    });
    const clientB: ProviderClient = vi.fn(async () => validOutput);
    const brief = await generateMarketBrief({
      snapshot,
      clients: { providerA: clientA, providerB: clientB },
      fallbackTemplates: templates,
    });
    expect(brief.modelUsed).toBe('providerB:primary');
    expect(clientA).toHaveBeenCalledTimes(1);
  });

  it('schema-invalid output advances to the next model', async () => {
    const clientA: ProviderClient = vi.fn(async ({ model }) =>
      model === 'meta/muse-ember-1.1:free' ? { en: { headline: '' }, ko: {} } : validOutput,
    );
    const brief = await generateMarketBrief({ snapshot, clients: { providerA: clientA }, fallbackTemplates: templates });
    expect(brief.modelUsed).toBe('providerA:secondary');
  });

  it('all providers failing returns rule_fallback with both locales valid', async () => {
    const failing: ProviderClient = vi.fn(async () => {
      throw httpError(500);
    });
    const brief = await generateMarketBrief({
      snapshot,
      clients: { providerA: failing, providerB: failing },
      fallbackTemplates: templates,
    });
    expect(brief.modelUsed).toBe('rule_fallback');
    expect(brief.locales.en.headline.length).toBeLessThanOrEqual(70);
    expect(brief.locales.ko.headline.length).toBeLessThanOrEqual(40);
    expect(brief.locales.en.marketMove).toContain('4.92%');
    expect(brief.locales.ko.marketMove).toContain('5.35%');
  });

  it('missing clients (no API keys) still produce a valid rule fallback', async () => {
    const brief = await generateMarketBrief({ snapshot, clients: {}, fallbackTemplates: templates });
    expect(brief.modelUsed).toBe('rule_fallback');
    expect(brief.locales.ko.verdictImpact.length).toBeGreaterThan(0);
  });
});
