import { QUANT_PARAMS } from '../../config/quantParams';

export interface AllocationWeights {
  shortCash: number;
  valueEquity: number;
  inflationHedge: number;
  growthEquity: number;
  floatingBond: number;
  longBonds: number;
}

export type AllocationKey = keyof AllocationWeights;

export const ALLOCATION_KEYS: AllocationKey[] = [
  'shortCash',
  'valueEquity',
  'inflationHedge',
  'growthEquity',
  'floatingBond',
  'longBonds',
];

export function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

export function calcHikePressure(r2027: number, r2028: number, currentFedMid: number): number {
  const p = QUANT_PARAMS.allocation;
  const diff27 = r2027 - currentFedMid;
  const diff28 = r2028 - r2027;
  return clamp(Math.round(p.basePressure + diff27 * p.diff27Weight + diff28 * p.diff28Weight), 0, 100);
}

export function calcAllocation(r2027: number, r2028: number, currentFedMid: number): AllocationWeights {
  const p = QUANT_PARAMS.allocation;
  const diff27 = r2027 - currentFedMid;
  const hikePressure = calcHikePressure(r2027, r2028, currentFedMid);

  let longBonds = clamp(Math.round(p.longBondBase * (1 - hikePressure / p.longBondCutoff)), 0, p.longBondMax);
  if (diff27 <= -0.25) {
    longBonds = Math.min(
      p.longBondMax,
      Math.max(longBonds, Math.round(p.cutBondFloorBase - diff27 * p.cutBondFloorWeight)),
    );
  }

  let shortCash = clamp(
    Math.round(p.shortCashBase + (hikePressure / 100) * p.shortCashPressureWeight),
    p.shortCashMin,
    p.shortCashMax,
  );
  const inflationHedge = clamp(
    Math.round(p.inflationBase + Math.max(0, diff27) * p.inflationWeight),
    p.inflationMin,
    p.inflationMax,
  );
  const floatingBond = clamp(
    Math.round(p.floatingBase + (hikePressure / 100) * p.floatingWeight),
    p.floatingMin,
    p.floatingMax,
  );

  const nonEqCap = 100 - p.minEquityFloor;
  const nonEq = longBonds + shortCash + inflationHedge + floatingBond;
  if (nonEq > nonEqCap) {
    shortCash = Math.max(p.shortCashMin, shortCash - (nonEq - nonEqCap));
  }

  const eqTotal = 100 - (longBonds + shortCash + inflationHedge + floatingBond);
  const valueShare = clamp(p.valueShareBase + diff27 * p.valueShareWeight, p.valueShareMin, p.valueShareMax);
  const valueEquity = Math.round(eqTotal * valueShare);
  const growthEquity = eqTotal - valueEquity;

  return { shortCash, valueEquity, inflationHedge, growthEquity, floatingBond, longBonds };
}
