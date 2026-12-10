import { QUANT_PARAMS, type BondKey, type DestKey } from '../../config/quantParams';
import { clamp } from './allocationFormulas';
import {
  calcBondReturn2Y,
  calcBondReturnShock,
  calcSgovReturns,
  calcSgovShockReturn,
  calcEquityReturns,
  calcEquityShockReturn,
} from './bondFormulas';

export interface SplitInput {
  principal: number;
  lossPct: number;
  sellPct: number;
  bondKey: BondKey;
  destKey: DestKey;
  bondYieldDelta2YBp: number;
  bondShockBp: number;
  r2027: number;
  r2028: number;
  /** Live snapshot fedFunds.mid — single source for the current policy-rate baseline. */
  currentFedMid: number;
}

export interface SplitResult {
  currentValue: number;
  keepValue: number;
  sellValue: number;
  lockedLoss: number;
  bondReturn2Y: number;
  bondReturnShock: number;
  destReturn2Y: number;
  destReturnShock: number;
  value2Y: number;
  net2YPct: number;
  valueStress: number;
  netStressPct: number;
}

export function simulateSplit(input: SplitInput): SplitResult {
  const principal = Math.max(0, input.principal);
  const loss = clamp(input.lossPct, 0, 100) / 100;
  const sell = clamp(input.sellPct, 0, 100) / 100;

  const currentValue = principal * (1 - loss);
  const keepValue = currentValue * (1 - sell);
  const sellValue = currentValue * sell;
  const lockedLoss = principal * loss * sell;

  const bondReturn2Y = calcBondReturn2Y(input.bondKey, input.bondYieldDelta2YBp);
  const bondReturnShock = calcBondReturnShock(input.bondKey, input.bondShockBp);

  let destReturn2Y: number;
  let destReturnShock: number;
  if (input.destKey === 'sgov') {
    destReturn2Y = calcSgovReturns(input.r2027, input.r2028, input.currentFedMid).return2Y;
    destReturnShock = calcSgovShockReturn(input.r2027, input.bondShockBp, input.currentFedMid);
  } else {
    destReturn2Y = calcEquityReturns(input.r2027).return2Y;
    destReturnShock = calcEquityShockReturn(input.r2027);
  }

  const value2Y = keepValue * (1 + bondReturn2Y) + sellValue * (1 + destReturn2Y);
  const valueStress = keepValue * (1 + bondReturnShock) + sellValue * (1 + destReturnShock);

  const net2YPct = principal > 0 ? (value2Y / principal - 1) * 100 : 0;
  const netStressPct = principal > 0 ? (valueStress / principal - 1) * 100 : 0;

  return {
    currentValue,
    keepValue,
    sellValue,
    lockedLoss,
    bondReturn2Y,
    bondReturnShock,
    destReturn2Y,
    destReturnShock,
    value2Y,
    net2YPct,
    valueStress,
    netStressPct,
  };
}

export function getRecommendedSellPct(
  bondKey: BondKey,
  bondYieldDelta2YBp: number,
  lossPct: number,
): number {
  const rules = QUANT_PARAMS.decisionRules;
  const isLong = bondKey === 'TLT';
  if (bondYieldDelta2YBp >= rules.highYieldRiseBp) {
    return isLong ? 70 : 55;
  }
  if (bondYieldDelta2YBp >= 0) {
    return isLong ? 35 : 40;
  }
  if (isLong) return 0;
  return lossPct <= rules.shallowLossThresholdPct ? 40 : 25;
}

export function roundTo25(value: number): number {
  return Math.round(value / 25) * 25;
}

export interface BondSliderSyncInput {
  rateMode: 'dotplot' | 'custom';
  r2027: number;
  r2028: number;
  currentFedMid: number;
}

export interface BondSliderValues {
  bondYieldDelta2YBp: number;
  bondShockBp: number;
}

export function syncBondSlidersFromTop(input: BondSliderSyncInput): BondSliderValues {
  if (input.rateMode === 'dotplot') {
    return { bondYieldDelta2YBp: -35, bondShockBp: 50 };
  }
  const delta = clamp(roundTo25(((input.r2028 - input.currentFedMid) * 0.45 - 0.35) * 100), -250, 250);
  const shock = clamp(
    roundTo25(Math.max(0.5, (input.r2027 - input.currentFedMid) * 0.6 + 0.2) * 100),
    25,
    250,
  );
  return { bondYieldDelta2YBp: delta, bondShockBp: shock };
}
