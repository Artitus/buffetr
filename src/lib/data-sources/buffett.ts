/**
 * Buffett indicator: US corporate equity market value ÷ nominal GDP, in percent.
 *
 * Quarterly: Fed Z.1 nonfinancial corporate equities at market value
 * (NCBEILQ027S, $M, end of quarter) ÷ GDP (SAAR, $B). This tracks the World
 * Bank annual ratio the seed history came from (2020: 198 vs 195).
 *
 * Daily nowcast: Z.1 lags about ten weeks, so past the last Z.1 quarter the
 * equity value is carried forward by the S&P 500 and divided by the latest GDP.
 */

import {
  fetchFredSeries,
  mapWithConcurrency,
  type FredFetchOptions,
} from "./fred";

export const BUFFETT_INPUTS = {
  EQUITIES: "NCBEILQ027S",
  GDP: "GDP",
  MARKET: "SP500",
} as const;

export const BUFFETT_QUARTERLY_SOURCE = "z1_gdp";
export const BUFFETT_NOWCAST_SOURCE = "z1_gdp_sp500";

export type BuffettPoint = {
  date: string;
  value: number;
  metadata: { source: string };
};

type Print = { date: string; value: number };

/** FRED labels a quarter by its first day; Z.1 levels are end of quarter. */
export function quarterEnd(label: string): string {
  const [year, month] = label.slice(0, 10).split("-").map(Number);
  const end = new Date(Date.UTC(year, month + 2, 0));
  return end.toISOString().slice(0, 10);
}

function shiftDays(day: string, days: number): string {
  const date = new Date(`${day}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function sorted(points: Print[]): Print[] {
  return points
    .filter((point) => Number.isFinite(point.value) && point.value > 0)
    .sort((a, b) => a.date.localeCompare(b.date));
}

/** Pure: build the spliced quarterly + nowcast series from raw FRED prints. */
export function buildBuffettSeries(
  equities: Print[],
  gdp: Print[],
  market: Print[]
): BuffettPoint[] {
  const gdpByQuarter = new Map(sorted(gdp).map((point) => [point.date.slice(0, 10), point.value]));
  const quarterly: Array<BuffettPoint & { equity: number }> = [];
  for (const point of sorted(equities)) {
    const label = point.date.slice(0, 10);
    const output = gdpByQuarter.get(label);
    if (!output) continue;
    quarterly.push({
      date: quarterEnd(label),
      value: (point.value / 1000 / output) * 100,
      equity: point.value,
      metadata: { source: BUFFETT_QUARTERLY_SOURCE },
    });
  }
  const anchor = quarterly.at(-1);
  const series: BuffettPoint[] = quarterly.map(({ date, value, metadata }) => ({
    date,
    value,
    metadata,
  }));
  if (!anchor) return series;

  const prices = sorted(market);
  const base = [...prices].reverse().find((point) => point.date <= anchor.date);
  const latestGdp = sorted(gdp).at(-1)?.value;
  if (!base || !latestGdp || shiftDays(base.date, 7) < anchor.date) return series;

  for (const price of prices) {
    if (price.date <= anchor.date) continue;
    const equity = anchor.equity * (price.value / base.value);
    series.push({
      date: price.date,
      value: (equity / 1000 / latestGdp) * 100,
      metadata: { source: BUFFETT_NOWCAST_SOURCE },
    });
  }
  return series;
}

/** Empty when either Z.1 or GDP is unreachable; quarterly-only when the S&P read fails. */
export async function fetchBuffettSeries(
  start = "1970-01-01",
  options?: FredFetchOptions & { concurrency?: number }
): Promise<BuffettPoint[]> {
  const today = new Date().toISOString().slice(0, 10);
  const tasks: Array<() => Promise<Print[]>> = [
    () => fetchFredSeries(BUFFETT_INPUTS.EQUITIES, start, undefined, 100000, options),
    () => fetchFredSeries(BUFFETT_INPUTS.GDP, start, undefined, 100000, options),
    // Z.1 trails its quarter end by about ten weeks; a year covers any gap.
    () => fetchFredSeries(BUFFETT_INPUTS.MARKET, shiftDays(today, -400), undefined, 10000, options),
  ];
  const [equities, gdp, market] = await mapWithConcurrency(
    tasks,
    options?.concurrency ?? 3,
    (task) => task()
  );
  if (equities.length === 0 || gdp.length === 0) return [];
  return buildBuffettSeries(equities, gdp, market);
}
