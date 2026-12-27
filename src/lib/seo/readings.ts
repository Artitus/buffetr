import { unstable_cache } from "next/cache";
import { computeBuffettPeaks, type BuffettPeaks } from "@/lib/buffett-peaks";
import {
  computeUsWagesMarkers,
  computeWagesToGdpMarkers,
  type TurningPoint,
} from "@/lib/historical-markers";
import { loadFullHistory } from "@/lib/full-history";
import { loadHistoricalSeed } from "@/lib/seed/load-historical";
import { normalizeSeries, type SeriesPoint } from "@/lib/series";
import type { MetricType } from "@/lib/supabase";
import { stickerNumber, verdictFromBuffett } from "@/lib/verdict";

export type Reading = {
  metric: MetricType;
  latest: SeriesPoint | null;
  yearAgo: SeriesPoint | null;
  high: SeriesPoint | null;
  low: SeriesPoint | null;
  first: SeriesPoint | null;
  /** At most SPARK_POINTS, oldest first, always ending on `latest`. */
  spark: SeriesPoint[];
  /** Dot-com and 2021 historical peak comparison (Buffett Indicator only). */
  peaks?: BuffettPeaks | null;
  /** Major historical peak/trough turning points (for Wages & Wages/GDP pages). */
  turningPoints?: TurningPoint[] | null;
};

const SPARK_POINTS = 240;
/** Crawlers and the home title wait this long for a cold read, then take the seed. */
const BUDGET_MS = 6_000;
const REVALIDATE_S = 3_600;

function summarize(metric: MetricType, points: SeriesPoint[]): Reading {
  const latest = points.at(-1) ?? null;
  let high: SeriesPoint | null = null;
  let low: SeriesPoint | null = null;
  for (const p of points) {
    if (!high || p.value > high.value) high = p;
    if (!low || p.value < low.value) low = p;
  }
  let yearAgo: SeriesPoint | null = null;
  if (latest) {
    const cutoff = new Date(`${latest.date}T00:00:00Z`);
    cutoff.setUTCFullYear(cutoff.getUTCFullYear() - 1);
    const day = cutoff.toISOString().slice(0, 10);
    for (const p of points) {
      if (p.date > day) break;
      yearAgo = p;
    }
  }
  const step = Math.max(1, Math.ceil(points.length / SPARK_POINTS));
  const spark = points.filter((_, i) => i % step === 0);
  if (latest && spark.at(-1) !== latest) spark.push(latest);
  const peaks =
    metric === "buffett_indicator" ? computeBuffettPeaks(points) : null;
  const turningPoints =
    metric === "wages_to_gdp"
      ? computeWagesToGdpMarkers(points)
      : metric === "us_wages"
        ? computeUsWagesMarkers(points)
        : null;
  return {
    metric,
    latest,
    yearAgo,
    high,
    low,
    first: points[0] ?? null,
    spark,
    peaks,
    turningPoints,
  };
}

async function seedReading(metric: MetricType): Promise<Reading> {
  const seed = await loadHistoricalSeed(metric);
  return summarize(metric, normalizeSeries(seed));
}

/** Same series the board draws: seed, public feeds and stored rows merged. */
const cachedLive = unstable_cache(
  async (metric: MetricType): Promise<Reading> => {
    const points = await Promise.race([
      loadFullHistory(metric),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), BUDGET_MS)),
    ]);
    // Throwing keeps a slow or empty read out of the cache.
    if (!points || points.length === 0) throw new Error(`no ${metric} read`);
    return summarize(metric, points);
  },
  ["seo-reading-v2"],
  { revalidate: REVALIDATE_S, tags: ["seo-reading"] }
);

export async function getReading(metric: MetricType): Promise<Reading> {
  try {
    return await cachedLive(metric);
  } catch {
    return seedReading(metric);
  }
}

export function displayNumber(metric: MetricType, value: number | null | undefined): string {
  if (value == null || !Number.isFinite(value)) return "—";
  const n = stickerNumber(metric, value);
  if (metric === "buffett_indicator") return `${n}%`;
  if (metric === "bitcoin" || metric === "gold" || metric === "anthropic_stock") return `$${n}`;
  if (metric === "federal_debt" || metric === "datacenter_spend" || metric === "us_wages") return `$${n}`;
  return n;
}

export function buffettWord(reading: Reading): string | null {
  const v = reading.latest?.value;
  return v == null ? null : verdictFromBuffett(v).copyWord;
}
