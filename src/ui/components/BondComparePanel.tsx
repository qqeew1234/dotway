import type { TranslationDictionary } from '../../i18n/types';

export interface BondScenarioRow {
  kind: 'recommended' | 'custom' | 'full';
  label: string;
  sellPct: number;
  keepFormatted: string;
  switchFormatted: string;
  projectedFormatted: string;
  netFormatted: string;
  netClass: 'pos' | 'neg' | 'neu';
  lockedFormatted: string;
  stressFormatted: string;
  recommended: boolean;
}

interface Props {
  dict: TranslationDictionary;
  bondKey: string;
  destKey: 'stock' | 'sgov';
  lossPct: number;
  customSellPct: number;
  ytmFormatted: string;
  durationFormatted: string;
  lossPresets: Array<{ value: number; label: string }>;
  scenarios: BondScenarioRow[];
  onSelectBond: (bond: string) => void;
  onLossChange: (value: number) => void;
  onSellChange: (value: number) => void;
  onApplyRecommended: () => void;
  onSelectDest: (dest: 'stock' | 'sgov') => void;
}

export function BondComparePanel(props: Props) {
  const { dict } = props;
  return (
    <section className="card" aria-label={dict.bond.title}>
      <h2>{dict.bond.title}</h2>
      <p style={{ color: 'var(--muted)', marginTop: 0 }}>{dict.bond.subtitle}</p>

      <div className="controls-row" role="group" aria-label={dict.bond.selectBond}>
        {['TLT', 'IEF', 'AGG'].map((ticker) => (
          <button
            key={ticker}
            type="button"
            className={props.bondKey === ticker ? 'btn primary' : 'btn'}
            onClick={() => props.onSelectBond(ticker)}
          >
            {ticker}
          </button>
        ))}
        <span className="chip num">{dict.bond.bondYtm} {props.ytmFormatted}</span>
        <span className="chip num">{dict.bond.bondDuration} {props.durationFormatted}</span>
      </div>

      <div className="controls-row">
        <label htmlFor="dw-loss" style={{ fontWeight: 700, fontSize: 13 }}>{dict.bond.lossLabel}</label>
        {props.lossPresets.map((preset) => (
          <button
            key={preset.value}
            type="button"
            className={props.lossPct === preset.value ? 'btn primary' : 'btn'}
            onClick={() => props.onLossChange(preset.value)}
          >
            {preset.label}
          </button>
        ))}
        <input
          id="dw-loss"
          type="number"
          min={0}
          max={80}
          step={1}
          value={props.lossPct}
          onChange={(e) => props.onLossChange(Number(e.target.value) || 0)}
          style={{ width: 90 }}
        />
        <span className="num">-{props.lossPct}%</span>
      </div>

      <div className="slider-row">
        <label htmlFor="dw-sell">{dict.bond.sellLabel}</label>
        <input
          id="dw-sell"
          type="range"
          min={0}
          max={100}
          step={5}
          value={props.customSellPct}
          onChange={(e) => props.onSellChange(Number(e.target.value))}
        />
        <output className="num">{props.customSellPct}%</output>
      </div>

      <div className="controls-row">
        <button type="button" className="btn primary" onClick={props.onApplyRecommended}>
          {dict.bond.applyRecommended}
        </button>
        <span style={{ fontWeight: 700, fontSize: 13 }}>{dict.bond.switchTo}</span>
        <span className="mode-toggle" role="group" aria-label={dict.bond.switchTo}>
          <button
            type="button"
            className={props.destKey === 'stock' ? 'active' : undefined}
            aria-pressed={props.destKey === 'stock'}
            onClick={() => props.onSelectDest('stock')}
          >
            {dict.bond.destStock}
          </button>
          <button
            type="button"
            className={props.destKey === 'sgov' ? 'active' : undefined}
            aria-pressed={props.destKey === 'sgov'}
            onClick={() => props.onSelectDest('sgov')}
          >
            {dict.bond.destSgov}
          </button>
        </span>
      </div>

      <div className="bond-cards">
        {props.scenarios.map((row) => (
          <article key={row.kind} className={row.recommended ? 'bond-card recommended' : 'bond-card'}>
            <h3>
              {row.label} · <span className="num">{row.sellPct}%</span>
            </h3>
            <div className="kv"><span>{dict.bond.keepBond}</span><b className="num">{row.keepFormatted}</b></div>
            <div className="kv"><span>{dict.bond.switchAmount}</span><b className="num">{row.switchFormatted}</b></div>
            <div className="kv"><span>{dict.bond.projected2y}</span><b className="num">{row.projectedFormatted}</b></div>
            <div className="kv"><span>{dict.bond.netVsPrincipal}</span><b className={`num ${row.netClass}`}>{row.netFormatted}</b></div>
            <div className="kv"><span>{dict.bond.lockedLossToday}</span><b className="num">{row.lockedFormatted}</b></div>
            <div className="kv"><span>{dict.bond.stressDrawdown}</span><b className={`num ${row.netClass}`}>{row.stressFormatted}</b></div>
          </article>
        ))}
      </div>
    </section>
  );
}
