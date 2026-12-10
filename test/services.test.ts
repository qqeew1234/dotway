import { describe, expect, it } from 'vitest';
import { buildAllocationViewModel } from '../src/services/allocationService';
import { buildBondComparison } from '../src/services/bondDecisionService';
import { parseScenario, serializeScenario, type ScenarioState } from '../src/services/urlStateService';
import { buildCopyReport } from '../src/services/exportService';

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
  it('defaults give cash34 equities39 hedges27 and verdict replace_6040_high', () => {
    const vm = buildAllocationViewModel(4.625, 4.125, 10000);
    expect(vm.summary).toEqual({ cash: 34, equities: 39, hedgesBonds: 27 });
    expect(vm.verdictKey).toBe('replace_6040_high');
    expect(vm.amounts.shortCash).toBe(3400);
    expect(vm.vs6040.longBonds).toBe(-37);
  });
  it('deep cuts flip verdict to rebuild_bonds', () => {
    const vm = buildAllocationViewModel(1.125, 0.625, 10000);
    expect(vm.verdictKey).toBe('rebuild_bonds');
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
