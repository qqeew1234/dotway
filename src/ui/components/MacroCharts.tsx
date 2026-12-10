import { useEffect, useRef } from 'react';
import type { TranslationDictionary } from '../../i18n/types';

export interface DotChartData {
  labels: string[];
  dec: number[];
  sep: number[];
  custom: number[] | null;
}

export interface CompareChartData {
  labels: string[];
  dotway: number[];
  traditional: number[];
}

interface Props {
  dict: TranslationDictionary;
  dotChart: DotChartData;
  compareChart: CompareChartData;
}

export function MacroCharts({ dict, dotChart, compareChart }: Props) {
  const dotRef = useRef<HTMLCanvasElement | null>(null);
  const compareRef = useRef<HTMLCanvasElement | null>(null);
  const chartsRef = useRef<Array<{ destroy: () => void }>>([]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const mod = (await import('chart.js/auto')) as unknown as {
        default: new (ctx: CanvasRenderingContext2D, config: unknown) => { destroy: () => void };
      };
      if (cancelled || !dotRef.current || !compareRef.current) return;
      const ChartCtor = mod.default;
      const dotDatasets: Array<Record<string, unknown>> = [
        {
          label: dict.charts.officialDec,
          data: dotChart.dec,
          borderColor: '#2563EB',
          backgroundColor: '#2563EB',
          tension: 0.25,
        },
        {
          label: dict.charts.officialSep,
          data: dotChart.sep,
          borderColor: '#94A3B8',
          borderDash: [6, 5],
          backgroundColor: '#94A3B8',
          tension: 0.25,
        },
      ];
      if (dotChart.custom) {
        dotDatasets.push({
          label: dict.charts.customPath,
          data: dotChart.custom,
          borderColor: '#D97706',
          backgroundColor: '#D97706',
          tension: 0.25,
        });
      }
      const dotChartInstance = new ChartCtor(dotRef.current.getContext('2d') as CanvasRenderingContext2D, {
        type: 'line',
        data: { labels: dotChart.labels, datasets: dotDatasets },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          scales: { y: { suggestedMin: 2.5, suggestedMax: 5.5, ticks: { callback: (v: number) => `${v}%` } } },
        },
      });
      const compareChartInstance = new ChartCtor(compareRef.current.getContext('2d') as CanvasRenderingContext2D, {
        type: 'bar',
        data: {
          labels: compareChart.labels,
          datasets: [
            { label: dict.charts.dotway, data: compareChart.dotway, backgroundColor: '#2563EB' },
            { label: dict.charts.traditional, data: compareChart.traditional, backgroundColor: '#94A3B8' },
          ],
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          scales: { y: { beginAtZero: true, ticks: { callback: (v: number) => `${v}%` } } },
        },
      });
      chartsRef.current = [dotChartInstance, compareChartInstance];
    })();
    return () => {
      cancelled = true;
      for (const chart of chartsRef.current) chart.destroy();
      chartsRef.current = [];
    };
  }, [dict, dotChart, compareChart]);

  return (
    <section className="card" aria-label={dict.charts.dotTitle}>
      <div className="chart-grid">
        <div>
          <h2>{dict.charts.dotTitle}</h2>
          <div className="chart-box"><canvas ref={dotRef} /></div>
        </div>
        <div>
          <h2>{dict.charts.compareTitle}</h2>
          <div className="chart-box"><canvas ref={compareRef} /></div>
        </div>
      </div>
    </section>
  );
}
