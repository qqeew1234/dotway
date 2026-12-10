export interface MacroSnapshot {
  asOfDate: string;
  fedFunds: { lower: number; upper: number; mid: number };
  dotPlot: { y2026: number; y2027: number; y2028: number; y2029: number; longerRun: number };
  previousDotPlot?: { y2026: number; y2027: number; y2028: number; y2029: number; longerRun: number };
  treasuryYields: { y2: number; y10: number; y20: number };
  marketIndices: { sp500: number; vix: number };
  macro: {
    pce2026: number;
    corePce2026: number;
    pce2027: number;
    corePce2027: number;
    gdp2026: number;
    gdp2027: number;
  };
  sourceStatus: 'live' | 'fallback_cached';
}

export const FRED_SERIES = {
  fedFundsUpper: 'DFEDTARU',
  fedFundsLower: 'DFEDTARL',
  dotMedian: 'FEDTARMD',
  treasury2Y: 'DGS2',
  treasury10Y: 'DGS10',
  treasury20Y: 'DGS20',
  sp500: 'SP500',
  vix: 'VIXCLS',
} as const;

export type FredSeriesKey = keyof typeof FRED_SERIES;

export interface FredObservation {
  date?: string;
  value?: string | number;
}

export function parseFirstValidObservation(observations: FredObservation[]): number | null {
  for (const obs of observations) {
    if (obs.value === undefined || obs.value === null) continue;
    const raw = String(obs.value).trim();
    if (raw === '.') continue;
    const num = Number(raw);
    if (Number.isFinite(num)) return num;
  }
  return null;
}

export type DotPlotYear = 2026 | 2027 | 2028 | 2029;

export type SnapshotValues = Partial<Record<FredSeriesKey, number | null>> & {
  dotPlotByYear?: Partial<Record<DotPlotYear, number>>;
};

/**
 * FEDTARMD is the annual SEP median path: one observation per projection
 * year (observation_date = "2027-01-01" etc.). With sort_order=desc the
 * first row is the LAST projection year (2029), so values must be mapped
 * by year — never take the first valid observation as a single year.
 */
export function parseDotPlotByYear(observations: FredObservation[]): Partial<Record<DotPlotYear, number>> {
  const out: Partial<Record<DotPlotYear, number>> = {};
  for (const obs of observations) {
    if (!obs.date) continue;
    const year = Number(obs.date.slice(0, 4));
    if (year !== 2026 && year !== 2027 && year !== 2028 && year !== 2029) continue;
    if (obs.value === undefined || obs.value === null) continue;
    const raw = String(obs.value).trim();
    if (raw === '.') continue;
    const num = Number(raw);
    if (Number.isFinite(num) && num > 0 && num <= 12) out[year as DotPlotYear] = num;
  }
  return out;
}

export function buildSnapshotFromValues(
  values: SnapshotValues,
  fallback: MacroSnapshot,
  asOfDate: string,
): MacroSnapshot {
  const upper = values.fedFundsUpper;
  const lower = values.fedFundsLower;
  const hasFedFunds = upper != null && lower != null && Number.isFinite(upper) && Number.isFinite(lower);

  const next: MacroSnapshot = {
    ...fallback,
    asOfDate,
    fedFunds: fallback.fedFunds,
    dotPlot: { ...fallback.dotPlot },
    treasuryYields: { ...fallback.treasuryYields },
    marketIndices: { ...fallback.marketIndices },
    macro: { ...fallback.macro },
    sourceStatus: hasFedFunds ? 'live' : 'fallback_cached',
  };

  if (!hasFedFunds) return next;

  next.fedFunds = { lower: lower as number, upper: upper as number, mid: ((upper as number) + (lower as number)) / 2 };
  if (values.dotPlotByYear) {
    const byYear = values.dotPlotByYear;
    if (byYear[2026] != null) next.dotPlot.y2026 = byYear[2026] as number;
    if (byYear[2027] != null) next.dotPlot.y2027 = byYear[2027] as number;
    if (byYear[2028] != null) next.dotPlot.y2028 = byYear[2028] as number;
    if (byYear[2029] != null) next.dotPlot.y2029 = byYear[2029] as number;
  }
  if (values.treasury2Y != null) next.treasuryYields.y2 = values.treasury2Y;
  if (values.treasury10Y != null) next.treasuryYields.y10 = values.treasury10Y;
  if (values.treasury20Y != null) next.treasuryYields.y20 = values.treasury20Y;
  if (values.sp500 != null) next.marketIndices.sp500 = values.sp500;
  if (values.vix != null) next.marketIndices.vix = values.vix;
  return next;
}

export interface FetchMacroOptions {
  apiKey?: string;
  fallback: MacroSnapshot;
  fetchFn?: typeof fetch;
  timeoutMs?: number;
  asOfDate?: string;
}

function fredUrl(seriesId: string, apiKey: string): string {
  const params = new URLSearchParams({
    series_id: seriesId,
    api_key: apiKey,
    file_type: 'json',
    sort_order: 'desc',
    limit: '5',
  });
  return `https://api.stlouisfed.org/fred/series/observations?${params.toString()}`;
}

async function fetchSeriesObservations(
  seriesId: string,
  apiKey: string,
  fetchFn: typeof fetch,
  timeoutMs: number,
): Promise<FredObservation[]> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetchFn(fredUrl(seriesId, apiKey), { signal: controller.signal });
    if (!res.ok) throw new Error(`FRED ${seriesId} HTTP ${res.status}`);
    const json = (await res.json()) as { observations?: FredObservation[] };
    return json.observations ?? [];
  } finally {
    clearTimeout(timer);
  }
}

async function fetchSeriesValue(
  seriesId: string,
  apiKey: string,
  fetchFn: typeof fetch,
  timeoutMs: number,
): Promise<number | null> {
  const observations = await fetchSeriesObservations(seriesId, apiKey, fetchFn, timeoutMs);
  return parseFirstValidObservation(observations);
}

export async function fetchMacroSnapshot(options: FetchMacroOptions): Promise<MacroSnapshot> {
  const { apiKey, fallback } = options;
  const asOfDate = options.asOfDate ?? fallback.asOfDate;
  if (!apiKey) return { ...fallback, sourceStatus: 'fallback_cached' };

  const fetchFn = options.fetchFn ?? fetch;
  const timeoutMs = options.timeoutMs ?? 8000;
  const entries = Object.entries(FRED_SERIES) as Array<[FredSeriesKey, string]>;

  try {
    const values: SnapshotValues = {};
    await Promise.all(
      entries.map(async ([key, seriesId]) => {
        try {
          if (key === 'dotMedian') {
            const observations = await fetchSeriesObservations(seriesId, apiKey, fetchFn, timeoutMs);
            values.dotPlotByYear = parseDotPlotByYear(observations);
          } else {
            values[key] = await fetchSeriesValue(seriesId, apiKey, fetchFn, timeoutMs);
          }
        } catch {
          if (key !== 'dotMedian') values[key] = null;
        }
      }),
    );
    return buildSnapshotFromValues(values, fallback, asOfDate);
  } catch {
    return { ...fallback, sourceStatus: 'fallback_cached' };
  }
}
