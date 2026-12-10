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

export function buildSnapshotFromValues(
  values: Partial<Record<FredSeriesKey, number | null>>,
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
  if (values.dotMedian != null && values.dotMedian > 0 && values.dotMedian <= 12) {
    next.dotPlot.y2027 = values.dotMedian;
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

async function fetchSeriesValue(
  seriesId: string,
  apiKey: string,
  fetchFn: typeof fetch,
  timeoutMs: number,
): Promise<number | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetchFn(fredUrl(seriesId, apiKey), { signal: controller.signal });
    if (!res.ok) throw new Error(`FRED ${seriesId} HTTP ${res.status}`);
    const json = (await res.json()) as { observations?: FredObservation[] };
    return parseFirstValidObservation(json.observations ?? []);
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchMacroSnapshot(options: FetchMacroOptions): Promise<MacroSnapshot> {
  const { apiKey, fallback } = options;
  const asOfDate = options.asOfDate ?? fallback.asOfDate;
  if (!apiKey) return { ...fallback, sourceStatus: 'fallback_cached' };

  const fetchFn = options.fetchFn ?? fetch;
  const timeoutMs = options.timeoutMs ?? 8000;
  const entries = Object.entries(FRED_SERIES) as Array<[FredSeriesKey, string]>;

  try {
    const pairs = await Promise.all(
      entries.map(async ([key, seriesId]) => {
        try {
          const value = await fetchSeriesValue(seriesId, apiKey, fetchFn, timeoutMs);
          return [key, value] as const;
        } catch {
          return [key, null] as const;
        }
      }),
    );
    const values: Partial<Record<FredSeriesKey, number | null>> = {};
    for (const [key, value] of pairs) values[key] = value;
    return buildSnapshotFromValues(values, fallback, asOfDate);
  } catch {
    return { ...fallback, sourceStatus: 'fallback_cached' };
  }
}
