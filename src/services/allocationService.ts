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

/**
 * Largest-remainder rounding: floor every share, then hand the leftover
 * dollars to the buckets with the largest fractional remainders so the
 * displayed amounts always sum exactly to the (rounded) budget.
 */
export function largestRemainderAmounts(
  budgetUsd: number,
  weights: AllocationWeights,
): Record<AllocationKey, number> {
  const budget = Math.max(0, budgetUsd);
  const exact = ALLOCATION_KEYS.map((key) => (budget * weights[key]) / 100);
  const amounts = exact.map((v) => Math.floor(v));
  const target = Math.round(budget);
  let remainder = target - amounts.reduce((sum, v) => sum + v, 0);
  const order = ALLOCATION_KEYS.map((_, i) => i).sort((a, b) => {
    const fa = exact[a] - Math.floor(exact[a]);
    const fb = exact[b] - Math.floor(exact[b]);
    return fb - fa || weights[ALLOCATION_KEYS[b]] - weights[ALLOCATION_KEYS[a]];
  });
  for (let i = 0; remainder > 0 && i < order.length; i += 1) {
    amounts[order[i]] += 1;
    remainder -= 1;
  }
  const out = {} as Record<AllocationKey, number>;
  ALLOCATION_KEYS.forEach((key, i) => {
    out[key] = amounts[i];
  });
  return out;
}

export function buildAllocationViewModel(
  r2027: number,
  r2028: number,
  budgetUsd: number,
  currentFedMid: number,
): AllocationViewModel {
  const weights = calcAllocation(r2027, r2028, currentFedMid);
  const hikePressure = calcHikePressure(r2027, r2028, currentFedMid);

  const amounts = largestRemainderAmounts(budgetUsd, weights);
  const vs6040 = {} as Record<AllocationKey, number>;
  for (const key of ALLOCATION_KEYS) {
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
