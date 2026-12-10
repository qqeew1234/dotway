import type { TranslationDictionary } from '../../i18n/types';

export interface AllocationRow {
  name: string;
  tickers: string;
  weight: number;
  amountFormatted: string;
  vsFormatted: string;
  vsClass: 'pos' | 'neg' | 'neu';
  changed: boolean;
}

interface Props {
  dict: TranslationDictionary;
  rows: AllocationRow[];
  budget: number;
  presets: Array<{ value: number; label: string }>;
  onBudgetChange: (value: number) => void;
}

export function AllocationTable({ dict, rows, budget, presets, onBudgetChange }: Props) {
  return (
    <section className="card" aria-label={dict.allocation.title}>
      <h2>{dict.allocation.title}</h2>
      <p style={{ color: 'var(--muted)', marginTop: 0 }}>{dict.allocation.subtitle}</p>
      <div className="controls-row">
        <label htmlFor="dw-budget" style={{ fontWeight: 700, fontSize: 13 }}>{dict.controls.budgetLabel}</label>
        <input
          id="dw-budget"
          type="number"
          min={0}
          step={100}
          value={budget}
          onChange={(e) => onBudgetChange(Number(e.target.value) || 0)}
          style={{ width: 160 }}
        />
        <span className="neu">{dict.controls.budgetUsd}</span>
        {presets.map((preset) => (
          <button
            key={preset.value}
            type="button"
            className={budget === preset.value ? 'btn primary' : 'btn'}
            onClick={() => onBudgetChange(preset.value)}
          >
            {preset.label}
          </button>
        ))}
      </div>
      <div style={{ overflowX: 'auto' }}>
        <table className="alloc">
          <thead>
            <tr>
              <th scope="col">{dict.allocation.colCategory}</th>
              <th scope="col">{dict.allocation.colTickers}</th>
              <th scope="col">{dict.allocation.colWeight}</th>
              <th scope="col">{dict.allocation.colAmount}</th>
              <th scope="col">{dict.allocation.colVs6040}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.name}>
                <td className="cat-name">{row.name}</td>
                <td className="tickers">{row.tickers}</td>
                <td className={row.changed ? 'num cell-changed' : 'num'}>{row.weight}%</td>
                <td className={row.changed ? 'num cell-changed' : 'num'}>{row.amountFormatted}</td>
                <td className={`${row.vsClass} num`}>{row.vsFormatted}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
