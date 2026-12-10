export const QUANT_PARAMS = {
  allocation: {
    basePressure: 56,
    diff27Weight: 52,
    diff28Weight: 8,
    longBondBase: 35,
    longBondCutoff: 85,
    longBondMax: 42,
    minEquityFloor: 18,
    shortCashBase: 12,
    shortCashPressureWeight: 28.2,
    shortCashMin: 6,
    shortCashMax: 44,
    inflationBase: 11,
    inflationWeight: 14,
    inflationMin: 6,
    inflationMax: 24,
    floatingBase: 4,
    floatingWeight: 2.6,
    floatingMin: 4,
    floatingMax: 10,
    valueShareBase: 0.58,
    valueShareWeight: 0.28,
    valueShareMin: 0.42,
    valueShareMax: 0.78,
    cutBondFloorBase: 25,
    cutBondFloorWeight: 18,
  },
  bonds: {
    TLT: { ytm: 0.0535, duration: 16.5, convexity: 340.0 },
    IEF: { ytm: 0.0492, duration: 7.2, convexity: 60.0 },
    AGG: { ytm: 0.0505, duration: 6.0, convexity: 45.0 },
  },
  destinations: {
    sgovExpenseDrag: 0.001,
    sgovMinRate: 0.002,
    equityBaseReturn: 0.085,
    equityRateSensitivity: -0.8,
    equityMinReturn: 0.035,
    equityMaxReturn: 0.115,
    equityBaseStress: -0.085,
    equityStressRateWeight: 0.02,
  },
  decisionRules: {
    highYieldRiseBp: 50,
    shallowLossThresholdPct: 10,
  },
  bondReturnFloor: -0.95,
} as const;

export type BondKey = keyof typeof QUANT_PARAMS.bonds;
export type DestKey = 'stock' | 'sgov';

// No CURRENT_FED_MID constant: the live snapshot's fedFunds.mid is the single
// source for the current policy-rate baseline and is threaded through the
// quant functions as an explicit `currentFedMid` parameter.
export const OFFICIAL_DOT_2027 = 4.625;
export const OFFICIAL_DOT_2028 = 4.125;

export const STATE_DEFAULTS = {
  rateMode: 'dotplot',
  custom2027: OFFICIAL_DOT_2027,
  custom2028: OFFICIAL_DOT_2028,
  bondYieldDelta2YBp: -35,
  bondShockBp: 50,
  investBudgetUsd: 10000,
  selectedBond: 'TLT',
  currentLossPct: 15,
  customSellPct: 30,
  switchDest: 'stock',
} as const;

export const RANGES = {
  r2027: { min: 1.125, max: 7.625, step: 0.25 },
  r2028: { min: 0.625, max: 7.625, step: 0.25 },
  bondYieldDelta2YBp: { min: -250, max: 250, step: 25 },
  bondShockBp: { min: 25, max: 250, step: 25 },
  currentLossPct: { min: 0, max: 80, step: 1 },
  customSellPct: { min: 0, max: 100, step: 5 },
  investBudgetUsd: { min: 0, max: 10000000, step: 1 },
} as const;
