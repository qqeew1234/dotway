import { describe, expect, it } from 'vitest';
import { buildAllocationViewModel, largestRemainderAmounts } from '../src/services/allocationService';
import { buildBondComparison } from '../src/services/bondDecisionService';
import { clampScenarioNumber, parseScenario, serializeScenario, type ScenarioState } from '../src/services/urlStateService';
import { buildCopyReport } from '../src/services/exportService';
import latest from '../src/config/macroSnapshots/latest.json';

// Live snapshot baseline for scenario tests. The default allocation assertion
// is a fixed calibration case, independent of scheduled snapshot updates.
const SNAPSHOT_MID = latest.fedFunds.mid;
const CALIBRATION_MID = 3.875;

const defaultState: ScenarioState = {
  rateMode: 'dotplot',
  custom2027: 4.625,
  custom2028: 4.125,
  bondYieldDelta2YBp: -35,
  bondShockBp: 50,
  bondSliderManual: false,
  investBudgetUsd: 10000,
  selectedBond: 'TLT',
  currentLossPct: 15,
  customSellPct: 30,
  switchDest: 'stock',
};

describe('allocation service view model', () => {
  it('defaults (calibration mid 3.875) give cash38 equities34 hedges28 and verdict replace_6040_high', () => {
    const vm = buildAllocationViewModel(4.625, 4.125, 10000, CALIBRATION_MID);
    expect(vm.summary).toEqual({ cash: 38, equities: 34, hedgesBonds: 28 });
    expect(vm.verdictKey).toBe('replace_6040_high');
    expect(vm.amounts.shortCash).toBe(3800);
    expect(vm.vs6040.longBonds).toBe(-40);
  });
  it('deep cuts flip verdict to rebuild_bonds', () => {
    const vm = buildAllocationViewModel(1.125, 0.625, 10000, SNAPSHOT_MID);
    expect(vm.verdictKey).toBe('rebuild_bonds');
  });
});

describe('largest-remainder amount rounding', () => {
  const weights = {
    shortCash: 38,
    valueEquity: 27,
    inflationHedge: 22,
    growthEquity: 7,
    floatingBond: 6,
    longBonds: 0,
  } as const;

  it('odd budget 999 distributes leftover dollars to largest remainders and sums exactly', () => {
    const amounts = largestRemainderAmounts(999, weights);
    expect(amounts).toEqual({
      shortCash: 379,
      valueEquity: 270,
      inflationHedge: 220,
      growthEquity: 70,
      floatingBond: 60,
      longBonds: 0,
    });
    expect(Object.values(amounts).reduce((s, v) => s + v, 0)).toBe(999);
  });

  it('amounts sum exactly to the budget across awkward budgets', () => {
    for (const budget of [0, 1, 2, 999, 3333, 10001, 123456]) {
      const amounts = largestRemainderAmounts(budget, weights);
      const sum = Object.values(amounts).reduce((s, v) => s + v, 0);
      expect(sum).toBe(budget);
      for (const [key, w] of Object.entries(weights)) {
        const exact = (budget * w) / 100;
        expect(Math.abs(amounts[key as keyof typeof amounts] - exact)).toBeLessThan(1);
      }
    }
  });

  it('view-model amounts never drift from the requested budget', () => {
    for (const budget of [999, 3333, 77777]) {
      const vm = buildAllocationViewModel(4.625, 4.125, budget, SNAPSHOT_MID);
      expect(Object.values(vm.amounts).reduce((s, v) => s + v, 0)).toBe(budget);
    }
  });
});

describe('bond decision service', () => {
  it('builds recommended/custom/full scenarios with shared schema', () => {
    const vm = buildBondComparison({
      bondKey: 'TLT',
      destKey: 'stock',
      lossPct: 15,
      customSellPct: 30,
      bondYieldDelta2YBp: -35,
      bondShockBp: 50,
      r2027: 4.625,
      r2028: 4.125,
      currentFedMid: SNAPSHOT_MID,
    });
    expect(vm.scenarios.map((s) => s.kind)).toEqual(['recommended', 'custom', 'full']);
    expect(vm.recommendedPct).toBe(0);
    expect(vm.scenarios[2].sellPct).toBe(100);
    expect(vm.scenarios[2].result.lockedLoss).toBe(1500);
  });
});

describe('TC-15 url scenario round-trip and clamping', () => {
  it('serializes non-defaults and parses them back', () => {
    const state: ScenarioState = { ...defaultState, rateMode: 'custom', custom2027: 5.125, selectedBond: 'IEF', currentLossPct: 20, customSellPct: 35 };
    const qs = serializeScenario(state);
    expect(qs).toContain('r27=5.125');
    expect(qs).toContain('bond=IEF');
    const parsed = parseScenario(`?${qs}`);
    expect(parsed.rateMode).toBe('custom');
    expect(parsed.custom2027).toBe(5.125);
    expect(parsed.selectedBond).toBe('IEF');
    expect(parsed.currentLossPct).toBe(20);
    expect(parsed.customSellPct).toBe(35);
  });

  it('clamps out-of-range values and rejects junk', () => {
    const parsed = parseScenario('?r27=99&r28=-5&loss=500&sell=37&bond=XXX&dest=moon');
    expect(parsed.custom2027).toBe(7.625);
    expect(parsed.custom2028).toBe(0.625);
    expect(parsed.currentLossPct).toBe(80);
    expect(parsed.customSellPct).toBe(35);
    expect(parsed.selectedBond).toBeUndefined();
    expect(parsed.switchDest).toBeUndefined();
  });

  it('default state serializes to empty string', () => {
    expect(serializeScenario(defaultState)).toBe('');
  });

  it('clampScenarioNumber falls back to field default for non-finite input (no NaN poisoning)', () => {
    expect(clampScenarioNumber('custom2027', Number.NaN)).toBe(4.625);
    expect(clampScenarioNumber('investBudgetUsd', Number.POSITIVE_INFINITY)).toBe(10000);
    expect(clampScenarioNumber('customSellPct', 37)).toBe(37);
    expect(clampScenarioNumber('currentLossPct', 999)).toBe(80);
  });
});

describe('export service', () => {
  it('formats a clipboard report without hard-coded currency logic', () => {
    const text = buildCopyReport({
      title: 'DotWay USD Plan',
      buyPlanHeading: 'Buy',
      bondPlanHeading: 'Bond',
      scenarioLine: 'Scenario: 2027 4.625% · 2028 4.125%',
      allocationRows: [{ name: 'Cash', weightPct: 34, amountUsd: 3400 }],
      bondRows: [{ label: 'Recommended', sellPct: 0, value2YUsd: 9918, netPct: -0.8 }],
      formatUsd: (v) => `$${v}`,
    });
    expect(text).toContain('Cash: 34% · $3400');
    expect(text).toContain('Recommended (0%): $9918 (-0.8%)');
  });
});
