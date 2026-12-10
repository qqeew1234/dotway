import { describe, expect, it } from 'vitest';
import {
  buildSnapshotFromValues,
  fetchMacroSnapshot,
  parseFirstValidObservation,
  type MacroSnapshot,
} from '../src/services/macroFeedService';

const fallback: MacroSnapshot = {
  asOfDate: '2026-12-09',
  fedFunds: { lower: 3.75, upper: 4.0, mid: 3.875 },
  dotPlot: { y2026: 4.125, y2027: 4.625, y2028: 4.125, y2029: 3.6, longerRun: 3.4 },
  treasuryYields: { y2: 4.78, y10: 4.92, y20: 5.35 },
  marketIndices: { sp500: 6845.2, vix: 16.4 },
  macro: { pce2026: 3.7, corePce2026: 3.3, pce2027: 2.4, corePce2027: 2.7, gdp2026: 2.9, gdp2027: 2.5 },
  sourceStatus: 'fallback_cached',
};

describe('TC-10 FRED parser skips holiday "." values', () => {
  it('parseFirstValidObservation returns first finite non-dot value', () => {
    expect(parseFirstValidObservation([{ value: '.' }, { value: '.' }, { value: '4.25' }])).toBe(4.25);
    expect(parseFirstValidObservation([{ value: '.' }])).toBeNull();
    expect(parseFirstValidObservation([{ value: 'abc' }, { value: 4.78 }])).toBe(4.78);
  });

  it('missing API key returns fallback_cached snapshot', async () => {
    const snap = await fetchMacroSnapshot({ fallback });
    expect(snap.sourceStatus).toBe('fallback_cached');
    expect(snap.fedFunds.mid).toBe(3.875);
  });

  it('HTTP 500 on every series falls back to cached snapshot', async () => {
    const fetchFn = (async () => ({ ok: false, status: 500, json: async () => ({}) })) as unknown as typeof fetch;
    const snap = await fetchMacroSnapshot({ apiKey: 'test', fallback, fetchFn });
    expect(snap.sourceStatus).toBe('fallback_cached');
  });

  it('successful mock FRED responses build a live snapshot', async () => {
    const bySeries: Record<string, string> = {
      DFEDTARU: '4.25',
      DFEDTARL: '4.00',
      FEDTARMD: '4.625',
      DGS2: '4.78',
      DGS10: '4.92',
      DGS20: '5.35',
      SP500: '6900.5',
      VIXCLS: '15.2',
    };
    const fetchFn = (async (url: string) => {
      const id = new URL(url).searchParams.get('series_id') ?? '';
      return {
        ok: true,
        status: 200,
        json: async () => ({ observations: [{ value: '.' }, { value: bySeries[id] }] }),
      };
    }) as unknown as typeof fetch;
    const snap = await fetchMacroSnapshot({ apiKey: 'test', fallback, fetchFn, asOfDate: '2026-12-10' });
    expect(snap.sourceStatus).toBe('live');
    expect(snap.fedFunds).toEqual({ lower: 4.0, upper: 4.25, mid: 4.125 });
    expect(snap.treasuryYields.y10).toBe(4.92);
    expect(snap.marketIndices.sp500).toBe(6900.5);
  });

  it('buildSnapshotFromValues without both bounds stays cached', () => {
    const snap = buildSnapshotFromValues({ fedFundsUpper: 4.25 }, fallback, '2026-12-10');
    expect(snap.sourceStatus).toBe('fallback_cached');
  });
});
