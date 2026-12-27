/**
 * Total US Worker Wages & Wages-to-GDP Ratio (%)
 *
 * Official BEA NIPA series via FRED — matched in nominal USD billions and frequency:
 * - Annual (1929–1946):
 *   - Numerator:   A034RC1A027NBEA — Compensation of Employees: Wages and Salaries (Billions of Dollars, Annual, NSA)
 *   - Denominator: GDPA            — Gross Domestic Product (Billions of Dollars, Annual, NSA)
 * - Quarterly (1947-Q1–present):
 *   - Numerator:   WASCUR          — Compensation of Employees: Wages and Salary Accruals (Billions of Dollars, Quarterly, SAAR)
 *   - Denominator: GDP             — Gross Domestic Product (Billions of Dollars, Quarterly, SAAR)
 *
 * Both annual and quarterly segments report the exact same BEA NIPA wages-and-salaries
 * concept (NIPA Table 1.12 / Table 2.1); 4-quarter averages of WASCUR match A034RC1A027NBEA
 * to rounding precision across 1947–present.
 */

import {
  fetchFredSeries,
  mapWithConcurrency,
  type FredFetchOptions,
} from "./fred";

export const WAGES_INPUTS = {
  ANNUAL_WAGES: "A034RC1A027NBEA",
  QUARTERLY_WAGES: "WASCUR",
  ANNUAL_GDP: "GDPA",
  QUARTERLY_GDP: "GDP",
} as const;

export const WAGES_ANNUAL_SOURCE = "fred_a034rc1a027nbea";
export const WAGES_QUARTERLY_SOURCE = "fred_wascur";
export const WAGES_GDP_ANNUAL_SOURCE = "bea_nipa_annual";
export const WAGES_GDP_QUARTERLY_SOURCE = "bea_nipa_quarterly";

export type WagePoint = {
  date: string;
  value: number;
  metadata: Record<string, string>;
};

type Print = { date: string; value: number };

function cleanSorted(points: Print[]): Print[] {
  const byDate = new Map<string, number>();
  for (const point of points) {
    if (!point || !Number.isFinite(point.value) || point.value <= 0) continue;
    const day = point.date.slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) continue;
    byDate.set(day, point.value);
  }
  return [...byDate.entries()]
    .map(([date, value]) => ({ date, value }))
    .sort((a, b) => a.date.localeCompare(b.date));
}

/**
 * Pure: splice annual BEA wages (A034RC1A027NBEA, 1929–1946) with quarterly
 * BEA wages (WASCUR, 1947–present), both in nominal billions of USD.
 */
export function buildUsWagesSeries(
  annualWages: Print[],
  quarterlyWages: Print[]
): WagePoint[] {
  const annual = cleanSorted(annualWages);
  const quarterly = cleanSorted(quarterlyWages);
  const spliceStart = quarterly[0]?.date ?? null;

  const series: WagePoint[] = [];
  for (const point of annual) {
    if (spliceStart && point.date >= spliceStart) break;
    series.push({
      date: point.date,
      value: point.value,
      metadata: {
        source: WAGES_ANNUAL_SOURCE,
        series: WAGES_INPUTS.ANNUAL_WAGES,
        frequency: "annual",
        unit: "billions_usd",
      },
    });
  }
  for (const point of quarterly) {
    series.push({
      date: point.date,
      value: point.value,
      metadata: {
        source: WAGES_QUARTERLY_SOURCE,
        series: WAGES_INPUTS.QUARTERLY_WAGES,
        frequency: "quarterly_saar",
        unit: "billions_usd",
      },
    });
  }
  return series;
}

/**
 * Pure: compute Wages-to-GDP (%) with strict unit (nominal $B) and frequency
 * matching: annual A034RC1A027NBEA / GDPA before the first matched quarterly
 * period, then quarterly SAAR WASCUR / GDP from 1947-Q1 onward.
 */
export function buildWagesToGdpSeries(
  annualWages: Print[],
  annualGdp: Print[],
  quarterlyWages: Print[],
  quarterlyGdp: Print[]
): WagePoint[] {
  const qGdpMap = new Map(cleanSorted(quarterlyGdp).map((p) => [p.date, p.value]));
  const quarterly: WagePoint[] = [];
  for (const wage of cleanSorted(quarterlyWages)) {
    const gdp = qGdpMap.get(wage.date);
    if (!gdp) continue;
    quarterly.push({
      date: wage.date,
      value: (wage.value / gdp) * 100,
      metadata: {
        source: WAGES_GDP_QUARTERLY_SOURCE,
        numerator: WAGES_INPUTS.QUARTERLY_WAGES,
        denominator: WAGES_INPUTS.QUARTERLY_GDP,
        frequency: "quarterly_saar",
      },
    });
  }

  const spliceStart = quarterly[0]?.date ?? null;
  const aGdpMap = new Map(cleanSorted(annualGdp).map((p) => [p.date, p.value]));
  const annual: WagePoint[] = [];
  for (const wage of cleanSorted(annualWages)) {
    if (spliceStart && wage.date >= spliceStart) break;
    const gdp = aGdpMap.get(wage.date);
    if (!gdp) continue;
    annual.push({
      date: wage.date,
      value: (wage.value / gdp) * 100,
      metadata: {
        source: WAGES_GDP_ANNUAL_SOURCE,
        numerator: WAGES_INPUTS.ANNUAL_WAGES,
        denominator: WAGES_INPUTS.ANNUAL_GDP,
        frequency: "annual",
      },
    });
  }

  return [...annual, ...quarterly];
}

export async function fetchUsWagesSeries(
  start = "1929-01-01",
  options?: FredFetchOptions & { concurrency?: number }
): Promise<WagePoint[]> {
  const tasks: Array<() => Promise<Print[]>> = [
    () => fetchFredSeries(WAGES_INPUTS.ANNUAL_WAGES, start, undefined, 10000, options),
    () => fetchFredSeries(WAGES_INPUTS.QUARTERLY_WAGES, start, undefined, 10000, options),
  ];
  const [annualWages, quarterlyWages] = await mapWithConcurrency(
    tasks,
    options?.concurrency ?? 2,
    (task) => task()
  );
  if (annualWages.length === 0 && quarterlyWages.length === 0) return [];
  return buildUsWagesSeries(annualWages, quarterlyWages);
}

export async function fetchWagesToGdpSeries(
  start = "1929-01-01",
  options?: FredFetchOptions & { concurrency?: number }
): Promise<WagePoint[]> {
  const { wagesToGdp } = await fetchWagesAndRatio(start, options);
  return wagesToGdp;
}

/** Fetch all four official FRED series once and derive both US wages and wages-to-GDP. */
export async function fetchWagesAndRatio(
  start = "1929-01-01",
  options?: FredFetchOptions & { concurrency?: number }
): Promise<{ usWages: WagePoint[]; wagesToGdp: WagePoint[] }> {
  const tasks: Array<() => Promise<Print[]>> = [
    () => fetchFredSeries(WAGES_INPUTS.ANNUAL_WAGES, start, undefined, 10000, options),
    () => fetchFredSeries(WAGES_INPUTS.QUARTERLY_WAGES, start, undefined, 10000, options),
    () => fetchFredSeries(WAGES_INPUTS.ANNUAL_GDP, start, undefined, 10000, options),
    () => fetchFredSeries(WAGES_INPUTS.QUARTERLY_GDP, start, undefined, 10000, options),
  ];
  const [annualWages, quarterlyWages, annualGdp, quarterlyGdp] =
    await mapWithConcurrency(
      tasks,
      options?.concurrency ?? 2,
      (task) => task()
    );

  return {
    usWages:
      annualWages.length > 0 || quarterlyWages.length > 0
        ? buildUsWagesSeries(annualWages, quarterlyWages)
        : [],
    wagesToGdp:
      (annualWages.length > 0 && annualGdp.length > 0) ||
      (quarterlyWages.length > 0 && quarterlyGdp.length > 0)
        ? buildWagesToGdpSeries(annualWages, annualGdp, quarterlyWages, quarterlyGdp)
        : [],
  };
}
