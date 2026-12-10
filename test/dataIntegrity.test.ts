import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  buildSnapshotFromValues,
  macroSnapshotSchema,
  parseMacroSnapshot,
  rotatePreviousDotPlot,
  snapshotsContentEqual,
  type MacroSnapshot,
} from '../src/services/macroFeedService';
import { briefContentEqual, marketBriefSchema, parseMarketBrief } from '../src/services/briefService';
import latest from '../src/config/macroSnapshots/latest.json';
import latestBrief from '../src/config/macroSnapshots/latestBrief.json';

const fallback: MacroSnapshot = {
  asOfDate: '2026-12-09',
  fedFunds: { lower: 3.75, upper: 4.0, mid: 3.875 },
  dotPlot: { y2026: 4.125, y2027: 4.625, y2028: 4.125, y2029: 3.6, longerRun: 3.4 },
  previousDotPlot: { y2026: 3.625, y2027: 4.1, y2028: 3.875, y2029: 3.5, longerRun: 3.2 },
  treasuryYields: { y2: 4.78, y10: 4.92, y20: 5.35 },
  marketIndices: { sp500: 6845.2, vix: 16.4 },
  macro: { pce2026: 3.7, corePce2026: 3.3, pce2027: 2.4, corePce2027: 2.7, gdp2026: 2.9, gdp2027: 2.5 },
  sourceStatus: 'fallback_cached',
};

describe('committed snapshot files pass runtime schemas', () => {
  it('latest.json parses as a valid MacroSnapshot', () => {
    expect(() => parseMacroSnapshot(latest)).not.toThrow();
    expect(macroSnapshotSchema.safeParse(latest).success).toBe(true);
  });

  it('latestBrief.json parses as a valid MarketBrief', () => {
    expect(() => parseMarketBrief(latestBrief)).not.toThrow();
    expect(marketBriefSchema.safeParse(latestBrief).success).toBe(true);
  });

  it('schema rejects inverted fed funds range and impossible values', () => {
    const broken = { ...fallback, fedFunds: { lower: 5, upper: 4, mid: 4.5 } };
    expect(macroSnapshotSchema.safeParse(broken).success).toBe(false);
    const badDate = { ...fallback, asOfDate: 'yesterday' };
    expect(macroSnapshotSchema.safeParse(badDate).success).toBe(false);
    const badVix = { ...fallback, marketIndices: { sp500: 100, vix: 9999 } };
    expect(macroSnapshotSchema.safeParse(badVix).success).toBe(false);
  });
});

describe('freshness honesty + range guards in buildSnapshotFromValues', () => {
  it('cached fallback keeps its original asOfDate (never relabelled as today)', () => {
    const snap = buildSnapshotFromValues({}, fallback, '2026-12-10');
    expect(snap.sourceStatus).toBe('fallback_cached');
    expect(snap.asOfDate).toBe('2026-12-09');
  });

  it('live snapshot uses the fetch date', () => {
    const snap = buildSnapshotFromValues({ fedFundsUpper: 4.25, fedFundsLower: 4.0 }, fallback, '2026-12-10');
    expect(snap.sourceStatus).toBe('live');
    expect(snap.asOfDate).toBe('2026-12-10');
  });

  it('out-of-range or non-finite series values keep fallback numbers', () => {
    const snap = buildSnapshotFromValues(
      { fedFundsUpper: 4.25, fedFundsLower: 4.0, treasury10Y: 999, sp500: Number.NaN, vix: -3, treasury2Y: 4.5 },
      fallback,
      '2026-12-10',
    );
    expect(snap.treasuryYields.y10).toBe(fallback.treasuryYields.y10);
    expect(snap.marketIndices.sp500).toBe(fallback.marketIndices.sp500);
    expect(snap.marketIndices.vix).toBe(fallback.marketIndices.vix);
    expect(snap.treasuryYields.y2).toBe(4.5);
  });
});

describe('previousDotPlot rotation', () => {
  it('moved dot path rotates the committed path into previousDotPlot', () => {
    const next: MacroSnapshot = { ...fallback, sourceStatus: 'live', dotPlot: { ...fallback.dotPlot, y2027: 4.875 } };
    const rotated = rotatePreviousDotPlot(next, fallback);
    expect(rotated.previousDotPlot).toEqual(fallback.dotPlot);
    expect(rotated.dotPlot.y2027).toBe(4.875);
  });

  it('unchanged dot path keeps the existing previousDotPlot', () => {
    const rotated = rotatePreviousDotPlot({ ...fallback, sourceStatus: 'live' }, fallback);
    expect(rotated.previousDotPlot).toEqual(fallback.previousDotPlot);
  });
});

describe('idempotent sync equality helpers', () => {
  it('snapshotsContentEqual distinguishes status/content changes', () => {
    expect(snapshotsContentEqual(fallback, structuredClone(fallback))).toBe(true);
    expect(snapshotsContentEqual(fallback, { ...fallback, sourceStatus: 'live' })).toBe(false);
  });

  it('briefContentEqual ignores volatile timestamps but not copy/model changes', () => {
    const a = parseMarketBrief(latestBrief);
    const retimestamped = { ...a, briefId: '2099-01-01T00:00:00Z', updatedAt: '2099-01-01T00:00:00.000Z' };
    expect(briefContentEqual(a, retimestamped)).toBe(true);
    const newCopy = { ...a, locales: { ...a.locales, en: { ...a.locales.en, headline: 'Different headline' } } };
    expect(briefContentEqual(a, newCopy)).toBe(false);
  });
});

describe('archive snapshot file is not a second stale source of truth', () => {
  it('2026-12.json seed snapshot was removed; latest.json is the only macro source', () => {
    const exists = (() => {
      try {
        readFileSync('src/config/macroSnapshots/2026-12.json', 'utf8');
        return true;
      } catch {
        return false;
      }
    })();
    expect(exists).toBe(false);
  });
});
