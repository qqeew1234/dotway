import { QUANT_PARAMS, OFFICIAL_DOT_2027, type BondKey } from '../../config/quantParams';
import { clamp } from './allocationFormulas';

export function calcBondReturn(bondKey: BondKey, deltaYield: number, years: 1 | 2): number {
  const spec = QUANT_PARAMS.bonds[bondKey];
  const raw = years * spec.ytm - spec.duration * deltaYield + 0.5 * spec.convexity * deltaYield * deltaYield;
  return Math.max(QUANT_PARAMS.bondReturnFloor, raw);
}

export function calcBondReturn2Y(bondKey: BondKey, deltaBp: number): number {
  return calcBondReturn(bondKey, deltaBp / 10000, 2);
}

export function calcBondReturnShock(bondKey: BondKey, shockBp: number): number {
  return calcBondReturn(bondKey, shockBp / 10000, 1);
}

export interface SgovReturns {
  rateYear1: number;
  rateYear2: number;
  return2Y: number;
}

export function calcSgovReturns(r2027: number, r2028: number, currentFedMid: number): SgovReturns {
  const d = QUANT_PARAMS.destinations;
  const rateYear1 = Math.max(d.sgovMinRate, (currentFedMid + r2027) / 200 - d.sgovExpenseDrag);
  const rateYear2 = Math.max(d.sgovMinRate, (r2027 + r2028) / 200 - d.sgovExpenseDrag);
  return {
    rateYear1,
    rateYear2,
    return2Y: (1 + rateYear1) * (1 + rateYear2) - 1,
  };
}

export function calcSgovShockReturn(r2027: number, shockBp: number, currentFedMid: number): number {
  const d = QUANT_PARAMS.destinations;
  const rateYear1 = Math.max(d.sgovMinRate, (currentFedMid + r2027) / 200 - d.sgovExpenseDrag);
  const deltaYield = shockBp / 10000;
  return Math.max(d.sgovMinRate, rateYear1 + 0.5 * deltaYield);
}

export interface EquityReturns {
  annualReturn: number;
  return2Y: number;
}

export function calcEquityReturns(r2027: number): EquityReturns {
  const d = QUANT_PARAMS.destinations;
  const annualReturn = clamp(
    d.equityBaseReturn + d.equityRateSensitivity * ((r2027 - OFFICIAL_DOT_2027) / 100),
    d.equityMinReturn,
    d.equityMaxReturn,
  );
  return { annualReturn, return2Y: (1 + annualReturn) * (1 + annualReturn) - 1 };
}

export function calcEquityShockReturn(r2027: number): number {
  const d = QUANT_PARAMS.destinations;
  return d.equityBaseStress - Math.max(0, (r2027 - OFFICIAL_DOT_2027) * d.equityStressRateWeight);
}
