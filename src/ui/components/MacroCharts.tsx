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

interface ChartInstanceLike {
  data: { labels?: string[]; datasets: Array<Record<string, unknown>> };
  update: () => void;
  destroy: () => void;
}

function buildDotDatasets(dict: TranslationDictionary, dotChart: DotChartData): Array<Record<string, unknown>> {
  const datasets: Array<Record<string, unknown>> = [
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
    datasets.push({
      label: dict.charts.customPath,
      data: dotChart.custom,
      borderColor: '#D97706',
      backgroundColor: '#D97706',
      tension: 0.25,
    });
  }
  return datasets;
}

function buildCompareDatasets(dict: TranslationDictionary, compareChart: CompareChartData): Array<Record<string, unknown>> {
  return [
    { label: dict.charts.dotway, data: compareChart.dotway, backgroundColor: '#2563EB' },
    { label: dict.charts.traditional, data: compareChart.traditional, backgroundColor: '#94A3B8' },
  ];
}

export function MacroCharts({ dict, dotChart, compareChart }: Props) {
  const dotRef = useRef<HTMLCanvasElement | null>(null);
  const compareRef = useRef<HTMLCanvasElement | null>(null);
  const instancesRef = useRef<{ dot?: ChartInstanceLike; compare?: ChartInstanceLike }>({});
  const latestRef = useRef({ dict, dotChart, compareChart });

  useEffect(() => {
    latestRef.current = { dict, dotChart, compareChart };
  });

  // Create charts once per locale (dataset labels are localized strings).
  // Explicit registration keeps unused chart.js controllers/scales out of the bundle.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      // Named destructuring lets the bundler tree-shake unused chart.js
      // controllers/scales (chart.js/auto ships the full library).
      const {
        Chart,
        CategoryScale,
        LinearScale,
        LineController,
        BarController,
        PointElement,
        LineElement,
        BarElement,
        Legend,
        Tooltip,
      } = await import('chart.js');
      if (cancelled || !dotRef.current || !compareRef.current) return;
      Chart.register(
        CategoryScale,
        LinearScale,
        LineController,
        BarController,
        PointElement,
        LineElement,
        BarElement,
        Legend,
        Tooltip,
      );
      const latest = latestRef.current;
      const dot = new Chart(dotRef.current.getContext('2d') as CanvasRenderingContext2D, {
        type: 'line',
        data: { labels: latest.dotChart.labels, datasets: buildDotDatasets(latest.dict, latest.dotChart) as never },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          scales: { y: { suggestedMin: 2.5, suggestedMax: 5.5, ticks: { callback: (v: string | number) => `${v}%` } } },
        },
      }) as unknown as ChartInstanceLike;
      const compare = new Chart(compareRef.current.getContext('2d') as CanvasRenderingContext2D, {
        type: 'bar',
        data: { labels: latest.compareChart.labels, datasets: buildCompareDatasets(latest.dict, latest.compareChart) as never },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          scales: { y: { beginAtZero: true, ticks: { callback: (v: string | number) => `${v}%` } } },
        },
      }) as unknown as ChartInstanceLike;
      instancesRef.current = { dot, compare };
    })();
    return () => {
      cancelled = true;
      instancesRef.current.dot?.destroy();
      instancesRef.current.compare?.destroy();
      instancesRef.current = {};
    };
  }, [dict]);

  // Data changes (slider drags, allocation shifts) update charts in place
  // instead of destroying and re-creating them on every render.
  useEffect(() => {
    const { dot, compare } = instancesRef.current;
    if (!dot || !compare) return;
    dot.data.labels = dotChart.labels;
    dot.data.datasets = buildDotDatasets(dict, dotChart);
    dot.update();
    compare.data.labels = compareChart.labels;
    compare.data.datasets = buildCompareDatasets(dict, compareChart);
    compare.update();
  }, [dict, dotChart, compareChart]);

  return (
    <section className="card" aria-label={dict.charts.dotTitle}>
      <div className="chart-grid">
        <div>
          <h2>{dict.charts.dotTitle}</h2>
          <div className="chart-box">
            <canvas ref={dotRef} role="img" aria-label={dict.charts.dotTitle}>
              {dict.charts.dotTitle}: {dotChart.dec.join(', ')}
            </canvas>
          </div>
        </div>
        <div>
          <h2>{dict.charts.compareTitle}</h2>
          <div className="chart-box">
            <canvas ref={compareRef} role="img" aria-label={dict.charts.compareTitle}>
              {dict.charts.compareTitle}: {compareChart.dotway.join(', ')}
            </canvas>
          </div>
        </div>
      </div>
    </section>
  );
}
