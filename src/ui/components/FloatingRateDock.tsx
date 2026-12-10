import type { AppState } from '../store/useDotWayStore';
import type { TranslationDictionary } from '../../i18n/types';

export interface SliderRange {
  min: number;
  max: number;
  step: number;
}

export interface DockRanges {
  r2027: SliderRange;
  r2028: SliderRange;
  bondYieldDelta2YBp: SliderRange;
  bondShockBp: SliderRange;
}

interface Props {
  dict: TranslationDictionary;
  state: AppState;
  ranges: DockRanges;
  summaryLine: string;
  onSetMode: (mode: 'dotplot' | 'custom') => void;
  onRateChange: (field: 'custom2027' | 'custom2028', value: number) => void;
  onBondSliderChange: (field: 'bondYieldDelta2YBp' | 'bondShockBp', value: number) => void;
  onToggleDock: () => void;
  onReset: () => void;
}

function SliderRows(props: Props) {
  const { dict, state, ranges } = props;
  return (
    <div>
      <div className="slider-row">
        <label htmlFor="dw-r2027">{dict.dock.r2027}</label>
        <input
          id="dw-r2027"
          type="range"
          min={ranges.r2027.min}
          max={ranges.r2027.max}
          step={ranges.r2027.step}
          value={state.custom2027}
          onChange={(e) => props.onRateChange('custom2027', Number(e.target.value))}
        />
        <output className="num">{state.custom2027.toFixed(3)}%</output>
      </div>
      <div className="slider-row">
        <label htmlFor="dw-r2028">{dict.dock.r2028}</label>
        <input
          id="dw-r2028"
          type="range"
          min={ranges.r2028.min}
          max={ranges.r2028.max}
          step={ranges.r2028.step}
          value={state.custom2028}
          onChange={(e) => props.onRateChange('custom2028', Number(e.target.value))}
        />
        <output className="num">{state.custom2028.toFixed(3)}%</output>
      </div>
      <div className="slider-row">
        <label htmlFor="dw-dy">{dict.dock.bondDelta}</label>
        <input
          id="dw-dy"
          type="range"
          min={ranges.bondYieldDelta2YBp.min}
          max={ranges.bondYieldDelta2YBp.max}
          step={ranges.bondYieldDelta2YBp.step}
          value={state.bondYieldDelta2YBp}
          onChange={(e) => props.onBondSliderChange('bondYieldDelta2YBp', Number(e.target.value))}
        />
        <output className="num">{state.bondYieldDelta2YBp}bp</output>
      </div>
      <div className="slider-row">
        <label htmlFor="dw-shock">{dict.dock.bondShock}</label>
        <input
          id="dw-shock"
          type="range"
          min={ranges.bondShockBp.min}
          max={ranges.bondShockBp.max}
          step={ranges.bondShockBp.step}
          value={state.bondShockBp}
          onChange={(e) => props.onBondSliderChange('bondShockBp', Number(e.target.value))}
        />
        <output className="num">+{state.bondShockBp}bp</output>
      </div>
      <p className="neu" style={{ fontSize: 12 }}>{dict.dock.manualNote}</p>
      <button type="button" className="btn" onClick={props.onReset}>{dict.dock.resetOfficial}</button>
    </div>
  );
}

export function FloatingRateDock(props: Props) {
  const { dict, state } = props;
  const toggle = (
    <span className="mode-toggle" role="group" aria-label="Rate mode">
      <button
        type="button"
        className={state.rateMode === 'dotplot' ? 'active' : undefined}
        aria-pressed={state.rateMode === 'dotplot'}
        onClick={() => props.onSetMode('dotplot')}
      >
        {dict.dock.dotPlot}
      </button>
      <button
        type="button"
        className={state.rateMode === 'custom' ? 'active' : undefined}
        aria-pressed={state.rateMode === 'custom'}
        onClick={() => props.onSetMode('custom')}
      >
        {dict.dock.customSliders}
      </button>
    </span>
  );

  return (
    <>
      <div className="dock-desktop">
        <div style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
          {toggle}
          <span className="num" style={{ fontWeight: 700, fontSize: 13 }}>{props.summaryLine}</span>
          <span style={{ flex: 1 }} />
          <button type="button" className="btn" onClick={props.onToggleDock} aria-expanded={state.dockExpanded}>
            {dict.dock.sliders} {state.dockExpanded ? '▴' : '▾'}
          </button>
        </div>
      </div>

      <div className="mobile-dock-pill">
        {toggle}
        <button type="button" className="btn" onClick={props.onToggleDock} aria-expanded={state.dockExpanded}>
          {dict.dock.sliders}
        </button>
      </div>

      {state.dockExpanded ? (
        <>
          <div className="bottom-sheet-backdrop" onClick={props.onToggleDock} />
          <div
            className="dock-panel bottom-sheet"
            role="dialog"
            aria-modal="true"
            aria-label={dict.dock.customSliders}
            onKeyDown={(e) => {
              if (e.key === 'Escape') props.onToggleDock();
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <strong>{dict.dock.customSliders}</strong>
              <button type="button" className="btn" autoFocus onClick={props.onToggleDock}>{dict.dock.close}</button>
            </div>
            <SliderRows {...props} />
          </div>
        </>
      ) : null}
    </>
  );
}
