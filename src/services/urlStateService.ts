import { RANGES, STATE_DEFAULTS, type BondKey, type DestKey } from '../config/quantParams';
import { clamp } from '../core/quant/allocationFormulas';

export interface ScenarioState {
  rateMode: 'dotplot' | 'custom';
  custom2027: number;
  custom2028: number;
  bondYieldDelta2YBp: number;
  bondShockBp: number;
  bondSliderManual: boolean;
  investBudgetUsd: number;
  selectedBond: BondKey;
  currentLossPct: number;
  customSellPct: number;
  switchDest: DestKey;
}

export { STATE_DEFAULTS };
export type { BondKey, DestKey };

const BOND_KEYS: BondKey[] = ['TLT', 'IEF', 'AGG'];

function isBondKey(value: string): value is BondKey {
  return (BOND_KEYS as string[]).includes(value);
}

function parseClamped(raw: string | null, range: { min: number; max: number }): number | null {
  if (raw === null) return null;
  const num = Number(raw);
  if (!Number.isFinite(num)) return null;
  return clamp(num, range.min, range.max);
}

export type NumericScenarioField =
  | 'custom2027'
  | 'custom2028'
  | 'bondYieldDelta2YBp'
  | 'bondShockBp'
  | 'currentLossPct'
  | 'customSellPct'
  | 'investBudgetUsd';

const FIELD_RANGES: Record<NumericScenarioField, { min: number; max: number }> = {
  custom2027: RANGES.r2027,
  custom2028: RANGES.r2028,
  bondYieldDelta2YBp: RANGES.bondYieldDelta2YBp,
  bondShockBp: RANGES.bondShockBp,
  currentLossPct: RANGES.currentLossPct,
  customSellPct: RANGES.customSellPct,
  investBudgetUsd: RANGES.investBudgetUsd,
};

export function clampScenarioNumber(field: NumericScenarioField, value: number): number {
  const range = FIELD_RANGES[field];
  // Non-finite input (NaN/Infinity from a cleared number field) must fall back
  // to the field default — propagating NaN poisons every derived calculation.
  if (!Number.isFinite(value)) return STATE_DEFAULTS[field];
  return clamp(value, range.min, range.max);
}

export function serializeScenario(state: ScenarioState): string {
  const params = new URLSearchParams();
  const set = (key: string, value: string | number, fallback: string | number) => {
    if (String(value) !== String(fallback)) params.set(key, String(value));
  };
  if (state.rateMode !== STATE_DEFAULTS.rateMode) params.set('mode', state.rateMode);
  set('r27', state.custom2027, STATE_DEFAULTS.custom2027);
  set('r28', state.custom2028, STATE_DEFAULTS.custom2028);
  set('dy', state.bondYieldDelta2YBp, STATE_DEFAULTS.bondYieldDelta2YBp);
  set('shock', state.bondShockBp, STATE_DEFAULTS.bondShockBp);
  set('budget', state.investBudgetUsd, STATE_DEFAULTS.investBudgetUsd);
  set('bond', state.selectedBond, STATE_DEFAULTS.selectedBond);
  set('loss', state.currentLossPct, STATE_DEFAULTS.currentLossPct);
  set('sell', state.customSellPct, STATE_DEFAULTS.customSellPct);
  set('dest', state.switchDest, STATE_DEFAULTS.switchDest);
  return params.toString();
}

export function parseScenario(search: string | URLSearchParams): Partial<ScenarioState> {
  const params = typeof search === 'string'
    ? new URLSearchParams(search.startsWith('?') ? search.slice(1) : search)
    : search;
  const out: Partial<ScenarioState> = {};

  const mode = params.get('mode');
  if (mode === 'custom' || mode === 'dotplot') out.rateMode = mode;

  const r27 = parseClamped(params.get('r27'), RANGES.r2027);
  if (r27 !== null) out.custom2027 = r27;
  const r28 = parseClamped(params.get('r28'), RANGES.r2028);
  if (r28 !== null) out.custom2028 = r28;
  const dy = parseClamped(params.get('dy'), RANGES.bondYieldDelta2YBp);
  if (dy !== null) out.bondYieldDelta2YBp = Math.round(dy);
  const shock = parseClamped(params.get('shock'), RANGES.bondShockBp);
  if (shock !== null) out.bondShockBp = Math.round(shock);
  const budget = parseClamped(params.get('budget'), RANGES.investBudgetUsd);
  if (budget !== null) out.investBudgetUsd = Math.round(budget);

  const bond = params.get('bond');
  if (bond) {
    const upper = bond.toUpperCase();
    if (isBondKey(upper)) out.selectedBond = upper;
  }
  const loss = parseClamped(params.get('loss'), RANGES.currentLossPct);
  if (loss !== null) out.currentLossPct = Math.round(loss);
  const sell = parseClamped(params.get('sell'), RANGES.customSellPct);
  if (sell !== null) out.customSellPct = Math.round(sell / 5) * 5;

  const dest = params.get('dest');
  if (dest === 'stock' || dest === 'sgov') out.switchDest = dest;

  if (!out.rateMode && (params.has('r27') || params.has('r28'))) out.rateMode = 'custom';
  if (params.has('dy') || params.has('shock')) out.bondSliderManual = true;

  return out;
}
