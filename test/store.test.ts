import { describe, expect, it } from 'vitest';
import { createInitialState, transitionState } from '../src/ui/store/useDotWayStore';
import latest from '../src/config/macroSnapshots/latest.json';

const SNAPSHOT_MID = latest.fedFunds.mid;

describe('TC-07 mode toggle state machine', () => {
  it('Custom Sliders expands dock; Fed Dot Plot closes it and resets manual bond sliders', () => {
    let state = createInitialState('en', SNAPSHOT_MID);
    state = transitionState(state, { type: 'SET_MODE', mode: 'custom' });
    expect(state.rateMode).toBe('custom');
    expect(state.dockExpanded).toBe(true);

    state = transitionState(state, { type: 'SET_BOND_SLIDER', field: 'bondYieldDelta2YBp', value: 100 });
    expect(state.bondSliderManual).toBe(true);
    expect(state.bondYieldDelta2YBp).toBe(100);

    state = transitionState(state, { type: 'SET_MODE', mode: 'dotplot' });
    expect(state.rateMode).toBe('dotplot');
    expect(state.dockExpanded).toBe(false);
    expect(state.bondSliderManual).toBe(false);
    expect(state.bondYieldDelta2YBp).toBe(-35);
    expect(state.bondShockBp).toBe(50);
  });

  it('top rates auto-sync bond sliders until manual override', () => {
    let state = createInitialState('en', SNAPSHOT_MID);
    state = transitionState(state, { type: 'SET_MODE', mode: 'custom' });
    const synced = state.bondYieldDelta2YBp;
    state = transitionState(state, { type: 'SET_RATE', field: 'custom2028', value: 5.125 });
    expect(state.bondYieldDelta2YBp).not.toBe(synced);

    state = transitionState(state, { type: 'SET_BOND_SLIDER', field: 'bondShockBp', value: 125 });
    const manualShock = state.bondShockBp;
    state = transitionState(state, { type: 'SET_RATE', field: 'custom2027', value: 5.625 });
    expect(state.bondShockBp).toBe(manualShock);
  });

  it('apply recommended sets custom sell pct via store', () => {
    let state = createInitialState('en', SNAPSHOT_MID);
    state = transitionState(state, { type: 'APPLY_RECOMMENDED', recommendedPct: 40 });
    expect(state.customSellPct).toBe(40);
  });
});
