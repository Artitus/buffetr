import type { MetricType } from "@/lib/supabase";
import type { SeriesPoint } from "@/lib/series";
import {
  RECEIPTS,
  stickerNumber,
  verdictFromBuffett,
  type ReceiptSlug,
} from "@/lib/verdict";

export const ALERT_SITE = "https://buffetr.com";

export type MoveKind = "band" | "day" | "week";

export interface Move {
  /** `${slug}:${kind}:${day}` — stable, so re-running detection never duplicates. */
  id: string;
  slug: ReceiptSlug;
  metric: MetricType;
  kind: MoveKind;
  /** Day of the print that moved, YYYY-MM-DD. */
  day: string;
  value: number;
  previous: number;
  /** Percent for "pct" receipts, raw units for "pts" and "pp". */
  change: number;
  line: string;
  url: string;
}

interface Threshold {
  unit: "pct" | "pts" | "pp";
  day: number;
  week: number;
}

/**
 * A "day" compares a print to the one before it when that one is at most 4 days
 * older (covers weekends). A "week" compares to the last print 7–14 days back.
 * Monthly/quarterly receipts rarely qualify; Buffett alerts on band flips instead.
 */
export const MOVE_THRESHOLDS: Record<ReceiptSlug, Threshold> = {
  buffett: { unit: "pts", day: 5, week: 10 },
  btc: { unit: "pct", day: 7, week: 15 },
  houses: { unit: "pct", day: 1.5, week: 3 },
  debt: { unit: "pct", day: 2, week: 4 },
  gold: { unit: "pct", day: 3, week: 6 },
  fear: { unit: "pts", day: 20, week: 30 },
  yield: { unit: "pp", day: 0.15, week: 0.3 },
  rates: { unit: "pp", day: 0.15, week: 0.3 },
};

const DAY_GAP = 4;
const WEEK_MIN = 7;
const WEEK_MAX = 14;

const UP = [
  "Somebody lit the stove.",
  "Elevator, no stairs.",
  "Grab the mitts.",
  "Up and to the right, loudly.",
];

const DOWN = [
  "Floor is lava.",
  "Stairs, no elevator.",
  "Somebody pulled the plug.",
  "Gravity sent a receipt.",
];

function daysBetween(from: string, to: string): number {
  return Math.round(
    (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000
  );
}

function changeOf(unit: Threshold["unit"], value: number, previous: number): number | null {
  if (unit !== "pct") return value - previous;
  if (previous === 0) return null;
  return ((value - previous) / Math.abs(previous)) * 100;
}

function formatChange(unit: Threshold["unit"], change: number): string {
  const sign = change >= 0 ? "+" : "-";
  const size = Math.abs(change);
  if (unit === "pct") return `${sign}${size.toFixed(1)}%`;
  if (unit === "pp") return `${sign}${size.toFixed(2)}pp`;
  return `${sign}${Math.round(size)} pts`;
}

function pick(list: string[], seed: string): string {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) hash = (hash * 31 + seed.charCodeAt(i)) | 0;
  return list[Math.abs(hash) % list.length];
}

function moveLine(
  name: string,
  metric: MetricType,
  kind: MoveKind,
  unit: Threshold["unit"],
  value: number,
  previous: number,
  change: number,
  id: string
): string {
  const number = stickerNumber(metric, value);
  if (kind === "band") {
    const now = verdictFromBuffett(value).word;
    const was = verdictFromBuffett(previous).word;
    return `${name} ${number}. ${now}. Was ${was}. ${pick(value > previous ? UP : DOWN, id)}`;
  }
  const span = kind === "day" ? "in a day" : "in a week";
  const quip = pick(change >= 0 ? UP : DOWN, id);
  return `${name} ${number}. ${formatChange(unit, change)} ${span}. ${quip}`;
}

function build(
  slug: ReceiptSlug,
  name: string,
  metric: MetricType,
  kind: MoveKind,
  unit: Threshold["unit"],
  point: SeriesPoint,
  previous: number,
  change: number
): Move {
  const id = `${slug}:${kind}:${point.date}`;
  return {
    id,
    slug,
    metric,
    kind,
    day: point.date,
    value: point.value,
    previous,
    change,
    line: moveLine(name, metric, kind, unit, point.value, previous, change, id),
    url: `${ALERT_SITE}/?m=${slug}`,
  };
}

/** Big moves in one receipt's series (oldest first, one point per day). */
export function detectReceiptMoves(slug: ReceiptSlug, points: SeriesPoint[]): Move[] {
  const receipt = RECEIPTS.find((r) => r.slug === slug);
  if (!receipt || points.length < 2) return [];
  const rule = MOVE_THRESHOLDS[slug];
  const moves: Move[] = [];
  let weekQuietUntil = "";

  for (let i = 1; i < points.length; i++) {
    const point = points[i];
    const prior = points[i - 1];

    if (
      slug === "buffett" &&
      verdictFromBuffett(point.value).word !== verdictFromBuffett(prior.value).word
    ) {
      moves.push(
        build(slug, receipt.name, receipt.metric, "band", rule.unit, point, prior.value, point.value - prior.value)
      );
    }

    let dayHit = false;
    if (daysBetween(prior.date, point.date) <= DAY_GAP) {
      const change = changeOf(rule.unit, point.value, prior.value);
      if (change !== null && Math.abs(change) >= rule.day) {
        dayHit = true;
        moves.push(
          build(slug, receipt.name, receipt.metric, "day", rule.unit, point, prior.value, change)
        );
      }
    }

    if (dayHit || point.date < weekQuietUntil) continue;
    let base: SeriesPoint | null = null;
    for (let j = i - 1; j >= 0; j--) {
      const gap = daysBetween(points[j].date, point.date);
      if (gap < WEEK_MIN) continue;
      if (gap <= WEEK_MAX) base = points[j];
      break;
    }
    if (!base) continue;
    const change = changeOf(rule.unit, point.value, base.value);
    if (change !== null && Math.abs(change) >= rule.week) {
      moves.push(
        build(slug, receipt.name, receipt.metric, "week", rule.unit, point, base.value, change)
      );
      // One week alert per stretch, not one per day of the same slide.
      const quiet = new Date(`${point.date}T00:00:00Z`);
      quiet.setUTCDate(quiet.getUTCDate() + WEEK_MIN);
      weekQuietUntil = quiet.toISOString().slice(0, 10);
    }
  }

  return moves;
}

const KIND_RANK: Record<MoveKind, number> = { band: 0, day: 1, week: 2 };

/** Every receipt's moves, newest first. */
export function detectMoves(
  series: Partial<Record<ReceiptSlug, SeriesPoint[]>>
): Move[] {
  const moves: Move[] = [];
  for (const receipt of RECEIPTS) {
    moves.push(...detectReceiptMoves(receipt.slug, series[receipt.slug] ?? []));
  }
  return moves.sort(
    (a, b) => b.day.localeCompare(a.day) || KIND_RANK[a.kind] - KIND_RANK[b.kind]
  );
}

/** Text for X: the line plus its deep link. */
export function postText(move: Pick<Move, "line" | "url">): string {
  return `${move.line} ${move.url}`;
}
