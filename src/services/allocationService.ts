import { calcAllocation, calcHikePressure, ALLOCATION_KEYS, type AllocationWeights, type AllocationKey } from '../core/quant/allocationFormulas';

export const TRADITIONAL_6040: AllocationWeights = {
  shortCash: 0,
  valueEquity: 30,
  inflationHedge: 0,
  growthEquity: 30,
  floatingBond: 0,
  longBonds: 40,
};

export type VerdictKey = 'replace_6040_high' | 'shift_cash_value' | 'rebuild_bonds';

export interface AllocationViewModel {
  weights: AllocationWeights;
  amounts: Record<AllocationKey, number>;
  vs6040: Record<AllocationKey, number>;
  hikePressure: number;
  verdictKey: VerdictKey;
  summary: { cash: number; equities: number; hedgesBonds: number };
  equityTotal: number;
  keys: AllocationKey[];
  compare: { labels: AllocationKey[]; dotway: number[]; traditional: number[] };
}

export interface RateSelection {
  rateMode: 'dotplot' | 'custom';
  custom2027: number;
  custom2028: number;
}

export function effectiveRates(
  selection: RateSelection,
  official: { y2027: number; y2028: number },
): { r2027: number; r2028: number } {
  return selection.rateMode === 'dotplot'
    ? { r2027: official.y2027, r2028: official.y2028 }
    : { r2027: selection.custom2027, r2028: selection.custom2028 };
}

export function verdictKeyForPressure(hikePressure: number): VerdictKey {
  if (hikePressure >= 70) return 'replace_6040_high';
  if (hikePressure >= 40) return 'shift_cash_value';
  return 'rebuild_bonds';
}

export function buildAllocationViewModel(r2027: number, r2028: number, budgetUsd: number): AllocationViewModel {
  const weights = calcAllocation(r2027, r2028);
  const hikePressure = calcHikePressure(r2027, r2028);

  const amounts = {} as Record<AllocationKey, number>;
  const vs6040 = {} as Record<AllocationKey, number>;
  for (const key of ALLOCATION_KEYS) {
    amounts[key] = Math.round((budgetUsd * weights[key]) / 100);
    vs6040[key] = weights[key] - TRADITIONAL_6040[key];
  }

  const equities = weights.valueEquity + weights.growthEquity;
  return {
    weights,
    amounts,
    vs6040,
    hikePressure,
    verdictKey: verdictKeyForPressure(hikePressure),
    summary: {
      cash: weights.shortCash,
      equities,
      hedgesBonds: 100 - weights.shortCash - equities,
    },
    equityTotal: equities,
    keys: [...ALLOCATION_KEYS],
    compare: {
      labels: [...ALLOCATION_KEYS],
      dotway: ALLOCATION_KEYS.map((k) => weights[k]),
      traditional: ALLOCATION_KEYS.map((k) => TRADITIONAL_6040[k]),
    },
  };
}
