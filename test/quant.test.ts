import { describe, expect, it } from 'vitest';
import { calcAllocation } from '../src/core/quant/allocationFormulas';
import { simulateSplit, getRecommendedSellPct, syncBondSlidersFromTop } from '../src/core/quant/splitSimulator';
import latest from '../src/config/macroSnapshots/latest.json';

// Grid and scenario tests use the live snapshot midpoint. TC-01 is a fixed
// calibration case and intentionally supplies its own baseline below.
const SNAPSHOT_MID = latest.fedFunds.mid;
const CALIBRATION_MID = 3.875;

const base = {
  principal: 10000,
  lossPct: 15,
  sellPct: 0,
  bondKey: 'TLT' as const,
  destKey: 'stock' as const,
  bondYieldDelta2YBp: -35,
  bondShockBp: 50,
  r2027: 4.625,
  r2028: 4.125,
  currentFedMid: SNAPSHOT_MID,
};

describe('TC-01 default allocation matches official dot plot calibration', () => {
  it('calcAllocation(4.625, 4.125, mid=3.875) === [38,27,22,7,6,0]', () => {
    const r = calcAllocation(4.625, 4.125, CALIBRATION_MID);
    expect([r.shortCash, r.valueEquity, r.inflationHedge, r.growthEquity, r.floatingBond, r.longBonds]).toEqual([38, 27, 22, 7, 6, 0]);
  });
});

describe('TC-02 full 783-combination grid sums to 100 with no negatives', () => {
  it('every grid point is valid', () => {
    let count = 0;
    for (let a = 1.125; a <= 7.6251; a += 0.25) {
      for (let b = 0.625; b <= 7.6251; b += 0.25) {
        count++;
        const r = calcAllocation(Number(a.toFixed(3)), Number(b.toFixed(3)), SNAPSHOT_MID);
        const sum = r.shortCash + r.valueEquity + r.inflationHedge + r.growthEquity + r.floatingBond + r.longBonds;
        expect(sum).toBe(100);
        for (const v of Object.values(r)) {
          expect(v).toBeGreaterThanOrEqual(0);
          expect(Number.isInteger(v)).toBe(true);
        }
      }
    }
    expect(count).toBe(783);
  });
});

describe('TC-03 deep cut scenario restores bonds', () => {
  it('calcAllocation(1.125, 0.625) longBonds>=35 and shortCash<=15', () => {
    const r = calcAllocation(1.125, 0.625, SNAPSHOT_MID);
    expect(r.longBonds).toBeGreaterThanOrEqual(35);
    expect(r.shortCash).toBeLessThanOrEqual(15);
  });
});

describe('TC-04 TLT keep-all with convexity', () => {
  it('keepVal 8500, sellVal 0, lockedLoss 0, val2Y approx 9919 (tolerance $5)', () => {
    const r = simulateSplit(base);
    expect(r.keepValue).toBe(8500);
    expect(r.sellValue).toBe(0);
    expect(r.lockedLoss).toBe(0);
    expect(r.value2Y).toBeGreaterThan(9919 - 5);
    expect(r.value2Y).toBeLessThan(9919 + 5);
  });
});

describe('TC-05 extreme shock stays positive with convexity', () => {
  it('TLT sell 100% dy +250bp yields positive value', () => {
    const r = simulateSplit({ ...base, sellPct: 100, bondYieldDelta2YBp: 250 });
    expect(r.value2Y).toBeGreaterThan(0);
    expect(Number.isFinite(r.value2Y)).toBe(true);
    const keepAll = simulateSplit({ ...base, sellPct: 0, bondYieldDelta2YBp: 250 });
    expect(keepAll.value2Y).toBeGreaterThan(0);
    // convexity-corrected value must be above the pure linear approximation
    const linearReturn = 2 * 0.0535 - 16.5 * 0.025;
    expect(keepAll.value2Y).toBeGreaterThan(8500 * (1 + linearReturn));
  });
});

describe('TC-06 boundary values are safe', () => {
  it('principal=0 and loss=0 produce no NaN/Infinity', () => {
    const a = simulateSplit({ ...base, principal: 0 });
    expect(a.net2YPct).toBe(0);
    expect(Number.isFinite(a.value2Y)).toBe(true);
    const b = simulateSplit({ ...base, lossPct: 0, sellPct: 50 });
    expect(Number.isFinite(b.value2Y)).toBe(true);
    expect(Number.isFinite(b.netStressPct)).toBe(true);
    expect(b.lockedLoss).toBe(0);
  });
});

describe('recommended sell policy (spec 4.3)', () => {
  it('matches all four rows', () => {
    expect(getRecommendedSellPct('TLT', 50, 15)).toBe(70);
    expect(getRecommendedSellPct('IEF', 50, 15)).toBe(55);
    expect(getRecommendedSellPct('TLT', 0, 15)).toBe(35);
    expect(getRecommendedSellPct('AGG', 49, 15)).toBe(40);
    expect(getRecommendedSellPct('TLT', -35, 5)).toBe(0);
    expect(getRecommendedSellPct('IEF', -35, 10)).toBe(40);
    expect(getRecommendedSellPct('IEF', -35, 15)).toBe(25);
  });
});

describe('bond slider sync (spec 4.4)', () => {
  it('dotplot mode resets to -35/+50', () => {
    expect(syncBondSlidersFromTop({ rateMode: 'dotplot', r2027: 6, r2028: 6, currentFedMid: SNAPSHOT_MID })).toEqual({
      bondYieldDelta2YBp: -35,
      bondShockBp: 50,
    });
  });
  it('custom mode derives and clamps values', () => {
    const v = syncBondSlidersFromTop({ rateMode: 'custom', r2027: 4.625, r2028: 4.125, currentFedMid: SNAPSHOT_MID });
    expect(v.bondShockBp).toBeGreaterThanOrEqual(25);
    expect(v.bondShockBp).toBeLessThanOrEqual(250);
    expect(v.bondYieldDelta2YBp).toBeGreaterThanOrEqual(-250);
    expect(v.bondYieldDelta2YBp).toBeLessThanOrEqual(250);
  });
});
