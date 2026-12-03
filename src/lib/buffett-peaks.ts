import type { SeriesPoint } from "@/lib/series";

export interface HistoricalPeak {
  id: "dotcom" | "peak2021";
  label: string;
  shortLabel: string;
  date: string;
  monthLabel: string;
  value: number;
  rounded: number;
}

export interface TodayReading {
  date: string | null;
  monthLabel: string;
  value: number;
  rounded: number;
}

export interface BuffettPeaks {
  dotCom: HistoricalPeak | null;
  peak2021: HistoricalPeak | null;
  today: TodayReading | null;
  scaleMax: number;
  cookedThreshold: number;
  vsDotComPts: number | null;
  vs2021Pts: number | null;
  summaryBadge: string | null;
}

const COOKED_THRESHOLD = 140;

const DOTCOM_WINDOW = { from: "1998-01-01", to: "2002-12-31" } as const;
const PEAK_2021_WINDOW = { from: "2020-01-01", to: "2022-12-31" } as const;

const MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
] as const;

export function formatPeakMonth(day: string | null | undefined): string {
  if (!day) return "Live";
  const match = /^(\d{4})-(\d{2})/.exec(day);
  if (!match) return day;
  const month = MONTHS[Number(match[2]) - 1];
  if (!month) return match[1];
  return `${month} ${match[1]}`;
}

function findPeakInWindow(
  points: readonly SeriesPoint[],
  from: string,
  to: string,
  meta: Pick<HistoricalPeak, "id" | "label" | "shortLabel">
): HistoricalPeak | null {
  let best: SeriesPoint | null = null;
  for (const point of points) {
    if (!point || !Number.isFinite(point.value) || point.value <= 0) continue;
    const day = point.date.slice(0, 10);
    if (day < from || day > to) continue;
    if (!best || point.value > best.value) {
      best = { date: day, value: point.value };
    }
  }
  if (!best) return null;
  return {
    ...meta,
    date: best.date,
    monthLabel: formatPeakMonth(best.date),
    value: best.value,
    rounded: Math.round(best.value),
  };
}

export function formatSignedPp(delta: number): string {
  if (delta > 0) return `+${delta}pp`;
  if (delta < 0) return `${delta}pp`;
  return "0pp";
}

function formatSummaryBadge(
  vsDotComPts: number | null,
  vs2021Pts: number | null
): string | null {
  if (vs2021Pts != null && vsDotComPts != null) {
    return `${formatSignedPp(vs2021Pts)} vs '21 · ${formatSignedPp(vsDotComPts)} vs '00`;
  }
  if (vs2021Pts != null) return `${formatSignedPp(vs2021Pts)} vs '21`;
  if (vsDotComPts != null) return `${formatSignedPp(vsDotComPts)} vs '00`;
  return null;
}

/**
 * Derive Dot-com (1998–2002) and 2021-cycle (2020–2022) peaks directly from
 * the Buffett Indicator series alongside the latest/live reading.
 */
export function computeBuffettPeaks(
  points: readonly SeriesPoint[] | null | undefined,
  liveValue?: number | null,
  liveDate?: string | null
): BuffettPeaks {
  const safePoints = points ?? [];
  const dotCom = findPeakInWindow(
    safePoints,
    DOTCOM_WINDOW.from,
    DOTCOM_WINDOW.to,
    { id: "dotcom", label: "Dot-com", shortLabel: "'00" }
  );
  const peak2021 = findPeakInWindow(
    safePoints,
    PEAK_2021_WINDOW.from,
    PEAK_2021_WINDOW.to,
    { id: "peak2021", label: "2021", shortLabel: "'21" }
  );

  const lastPoint = safePoints.at(-1) ?? null;
  const resolvedValue =
    liveValue != null && Number.isFinite(liveValue) && liveValue > 0
      ? liveValue
      : lastPoint && Number.isFinite(lastPoint.value) && lastPoint.value > 0
        ? lastPoint.value
        : null;
  const resolvedDate =
    liveDate ?? (lastPoint ? lastPoint.date.slice(0, 10) : null);

  const today: TodayReading | null =
    resolvedValue != null
      ? {
          date: resolvedDate,
          monthLabel: formatPeakMonth(resolvedDate),
          value: resolvedValue,
          rounded: Math.round(resolvedValue),
        }
      : null;

  const maxVal = Math.max(
    dotCom?.value ?? 0,
    peak2021?.value ?? 0,
    today?.value ?? 0,
    COOKED_THRESHOLD
  );
  const scaleMax = Math.max(160, Math.ceil((maxVal * 1.04) / 10) * 10);

  const vsDotComPts =
    today && dotCom ? today.rounded - dotCom.rounded : null;
  const vs2021Pts =
    today && peak2021 ? today.rounded - peak2021.rounded : null;

  return {
    dotCom,
    peak2021,
    today,
    scaleMax,
    cookedThreshold: COOKED_THRESHOLD,
    vsDotComPts,
    vs2021Pts,
    summaryBadge: formatSummaryBadge(vsDotComPts, vs2021Pts),
  };
}
