import type { SeriesMap, SeriesPoint } from "@/lib/series";
import {
  filterByRange,
  receiptBySlug,
  RECEIPTS,
  stickerNumber,
  type RangeWord,
  type ReceiptSlug,
} from "@/lib/verdict";

/** Stable ink for each receipt. Buffett is repainted with the sticker color. */
export const RECEIPT_COLOR: Record<ReceiptSlug, string> = {
  buffett: "#d5dde8",
  btc: "#f7931a",
  houses: "#7dd3fc",
  debt: "#c4b5fd",
  gold: "#f5d061",
  fear: "#fb7185",
  yield: "#34d399",
  rates: "#38bdf8",
  datacenter: "#a3e635",
  anthropic: "#e879f9",
  wages: "#60a5fa",
  "wages-gdp": "#2dd4bf",
};

export interface OverlayEntry {
  slug: ReceiptSlug;
  name: string;
  color: string;
  correlation: number | null;
  /** 0–100 within this series' own min and max on the selected range. */
  points: SeriesPoint[];
  /** Same dates as `points`, in the series' own units. */
  actual: SeriesPoint[];
  /**
   * Last print carried flat to today on the 0–100 scale: [last print, today].
   * Empty when the series already printed today.
   */
  held: SeriesPoint[];
}

/** Days the overlay x-axis must cover, YYYY-MM-DD. */
export interface OverlaySpan {
  from: string;
  to: string;
}

/** Historical event marker: Berkshire Hathaway announcement of Warren Buffett's death. */
export const BUFFETT_DEATH_DATE = "2026-12-01";
export const BUFFETT_DEATH_LABEL = "Buffett died";

export interface MarkerLayout {
  lineX: number;
  labelLeft: number;
  alignRight: boolean;
}

export interface PeakCalloutInput {
  id: string;
  text: string;
  x: number | null;
  y: number | null;
  labelWidth: number;
  kind?: "peak" | "trough";
  color?: string;
  priority?: number;
  seriesSlug?: ReceiptSlug;
}

export interface PeakCalloutLayout {
  id: string;
  text: string;
  dotX: number;
  dotY: number;
  labelLeft: number;
  labelTop: number;
  width: number;
  kind: "peak" | "trough";
  color?: string;
  seriesSlug?: ReceiptSlug;
}

/**
 * Compute non-overlapping pixel positions for historical peak and trough callouts
 * anchored directly to series curves. Drops lower-priority callouts instead of
 * letting them collide with the legend, right-edge tags, top event label, bottom
 * era rail, or another callout.
 */
export function resolvePeakCallouts(
  inputs: readonly PeakCalloutInput[],
  plotWidth: number,
  plotHeight: number,
  compact: boolean
): PeakCalloutLayout[] {
  if (plotWidth <= 0 || plotHeight <= 0) return [];
  const labelHeight = 18;
  const rightSafe = plotWidth - (compact ? 44 : 56);
  const topSafe = 24;
  const bottomSafe = Math.max(topSafe + labelHeight + 4, plotHeight - 26);
  const placed: PeakCalloutLayout[] = [];

  const ordered = inputs
    .map((item, index) => ({ item, index }))
    .sort(
      (a, b) =>
        (a.item.priority ?? 10) - (b.item.priority ?? 10) || a.index - b.index
    );

  const hitsLegend = (left: number, top: number, right: number, bottom: number) =>
    compact
      ? left < 104 && top < 38 && right > 0 && bottom > 0
      : left < 186 && top < 236 && right > 0 && bottom > 0;

  for (const { item } of ordered) {
    if (
      item.x == null ||
      item.y == null ||
      !Number.isFinite(item.x) ||
      !Number.isFinite(item.y)
    ) {
      continue;
    }
    if (item.x < 10 || item.x > (compact ? rightSafe : plotWidth - 12)) continue;
    if (item.y < 10 || item.y > plotHeight - 10) continue;

    // Keep clear of the top-left legend / mobile Lines button.
    const inLegend = compact
      ? item.x < 104 && item.y < 38
      : item.x < 186 && item.y < 236;
    if (inLegend) continue;

    const kind = item.kind ?? "peak";
    const width = Math.max(46, item.labelWidth);
    let labelLeft = item.x - width / 2;
    let labelTop =
      kind === "trough" ? item.y + 8 : item.y - labelHeight - 8;

    // Flip vertically when outside safe vertical rails.
    if (kind === "peak" && labelTop < topSafe) {
      const below = item.y + 8;
      if (below + labelHeight <= bottomSafe) {
        labelTop = below;
      } else {
        labelTop = Math.max(
          topSafe,
          Math.min(bottomSafe - labelHeight, item.y - labelHeight / 2)
        );
        labelLeft = item.x - width - 9;
      }
    } else if (kind === "trough" && labelTop + labelHeight > bottomSafe) {
      const above = item.y - labelHeight - 8;
      if (above >= topSafe) {
        labelTop = above;
      } else {
        labelTop = Math.max(
          topSafe,
          Math.min(bottomSafe - labelHeight, item.y - labelHeight / 2)
        );
        labelLeft = item.x - width - 9;
      }
    }

    if (labelLeft + width > rightSafe) {
      labelLeft = item.x - width - 9;
    }
    labelLeft = Math.max(8, Math.min(rightSafe - width, labelLeft));

    // If centered pill clips the top-left legend, try placing it to the right of the dot.
    if (hitsLegend(labelLeft, labelTop, labelLeft + width, labelTop + labelHeight)) {
      const shiftedRight = Math.min(rightSafe - width, Math.round(item.x + 9));
      if (
        shiftedRight > item.x &&
        !hitsLegend(shiftedRight, labelTop, shiftedRight + width, labelTop + labelHeight)
      ) {
        labelLeft = shiftedRight;
      } else {
        continue;
      }
    }

    const overlapsExisting = placed.some(
      (prev) =>
        labelLeft < prev.labelLeft + prev.width + 6 &&
        labelLeft + width + 6 > prev.labelLeft &&
        labelTop < prev.labelTop + labelHeight + 4 &&
        labelTop + labelHeight + 4 > prev.labelTop
    );
    if (overlapsExisting) continue;

    placed.push({
      id: item.id,
      text: item.text,
      dotX: Math.round(item.x),
      dotY: Math.round(item.y),
      labelLeft: Math.round(labelLeft),
      labelTop: Math.round(labelTop),
      width,
      kind,
      color: item.color,
      seriesSlug: item.seriesSlug,
    });
  }

  return placed;
}

/**
 * Compute pixel placement for a vertical date marker and its floating label.
 * Returns null when the marker coordinate is outside the visible plot width.
 */
export function resolveMarkerLayout(
  x: number | null,
  plotWidth: number,
  labelWidth = 92
): MarkerLayout | null {
  if (x == null || !Number.isFinite(x) || plotWidth <= 0) return null;
  if (x < -1 || x > plotWidth + 1) return null;
  const lineX = Math.max(1, Math.min(plotWidth - 1, x));
  const gap = 6;
  const pad = 6;
  const fitsRight = lineX + gap + labelWidth <= plotWidth - pad;
  if (fitsRight && lineX < plotWidth * 0.65) {
    return { lineX, labelLeft: lineX + gap, alignRight: false };
  }
  const rightEdge = Math.max(pad + labelWidth, Math.min(plotWidth - pad, lineX - gap));
  return { lineX, labelLeft: rightEdge - labelWidth, alignRight: true };
}

const MIN_PAIRS = 3;
/** Fear prints daily; the drawn line is its trailing mean so the overlay reads. */
const FEAR_SMOOTH_DAYS = 30;
/** Quarterly debt still lines up with an annual Buffett print inside this window. */
const MAX_GAP_DAYS = 120;

/**
 * Map each point onto that series' own span so different units share one plot.
 * A flat series sits on the midline.
 */
export function percentOfRange(points: SeriesPoint[]): SeriesPoint[] {
  if (points.length === 0) return [];
  let min = Infinity;
  let max = -Infinity;
  for (const point of points) {
    if (point.value < min) min = point.value;
    if (point.value > max) max = point.value;
  }
  const span = max - min;
  if (!Number.isFinite(span) || span === 0) {
    return points.map((point) => ({ date: point.date, value: 50 }));
  }
  return points.map((point) => ({
    date: point.date,
    value: ((point.value - min) / span) * 100,
  }));
}

export interface HoverReading {
  slug: ReceiptSlug;
  name: string;
  color: string;
  value: string;
  /** True past the last real print, where the line is the held value. */
  held: boolean;
}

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

const RECEIPT_ORDER = new Map(RECEIPTS.map((receipt, index) => [receipt.slug, index]));

/** Last real print on `day` while that series' line is still drawn. */
function valueOn(points: SeriesPoint[], day: string, heldUntil: string | null): number | null {
  if (points.length === 0) return null;
  const end = heldUntil ?? points[points.length - 1].date;
  if (day < points[0].date || day > end) return null;
  let lo = 0;
  let hi = points.length - 1;
  let hit = 0;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (points[mid].date <= day) {
      hit = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  const value = points[hit]?.value;
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

/**
 * Sticker rows for one chart day. Values are the series' own units.
 * A series is included only while its line (real or held) covers that day
 * and it is not hidden.
 * Order follows the receipt strip: Buffett, BTC, Houses, Debt, Gold, Fear, 10Y-2Y, Mortgage.
 */
export function hoverReadings(
  lines: OverlayEntry[],
  day: string,
  hidden?: ReadonlySet<ReceiptSlug>
): HoverReading[] {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return [];
  const rows: HoverReading[] = [];
  for (const line of lines) {
    if (hidden?.has(line.slug)) continue;
    const heldUntil = line.held.at(-1)?.date ?? null;
    const value = valueOn(line.actual, day, heldUntil);
    if (value == null) continue;
    const lastReal = line.actual.at(-1)?.date.slice(0, 10) ?? day;
    rows.push({
      slug: line.slug,
      name: line.name,
      color: line.color,
      value: stickerNumber(receiptBySlug(line.slug).metric, value),
      held: day > lastReal,
    });
  }
  rows.sort(
    (a, b) => (RECEIPT_ORDER.get(a.slug) ?? 0) - (RECEIPT_ORDER.get(b.slug) ?? 0)
  );
  return rows;
}

export function stickerDate(day: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day);
  if (!match) return day;
  const month = MONTHS[Number(match[2]) - 1];
  if (!month) return day;
  return `${month} ${Number(match[3])}, ${match[1]}`;
}

/** Crosshair time from lightweight-charts, as YYYY-MM-DD. */
export function chartDay(time: unknown): string | null {
  if (typeof time === "string") {
    const day = time.slice(0, 10);
    return /^\d{4}-\d{2}-\d{2}$/.test(day) ? day : null;
  }
  if (typeof time === "number" && Number.isFinite(time)) {
    const date = new Date(time * 1000);
    if (Number.isNaN(date.getTime())) return null;
    const month = String(date.getUTCMonth() + 1).padStart(2, "0");
    const day = String(date.getUTCDate()).padStart(2, "0");
    return `${date.getUTCFullYear()}-${month}-${day}`;
  }
  if (!time || typeof time !== "object") return null;
  if (!("year" in time) || !("month" in time) || !("day" in time)) return null;
  const year = Number(time.year);
  const month = Number(time.month);
  const day = Number(time.day);
  if (!Number.isInteger(year) || !Number.isInteger(month) || !Number.isInteger(day)) return null;
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

export function formatCorrelation(value: number | null): string {
  if (value == null || !Number.isFinite(value)) return "—";
  const clamped = Math.max(-1, Math.min(1, value));
  return clamped.toFixed(2);
}

function dayEpochMs(day: string): number {
  if (day.length >= 10 && day[4] === "-" && day[7] === "-") {
    const y = Number(day.slice(0, 4));
    const m = Number(day.slice(5, 7));
    const d = Number(day.slice(8, 10));
    if (Number.isInteger(y) && Number.isInteger(m) && Number.isInteger(d)) {
      return Date.UTC(y, m - 1, d);
    }
  }
  return Date.parse(`${day}T00:00:00Z`);
}

function daysBetween(earlier: string, later: string): number {
  const start = dayEpochMs(earlier);
  const end = dayEpochMs(later);
  if (!Number.isFinite(start) || !Number.isFinite(end)) return Number.POSITIVE_INFINITY;
  return Math.round((end - start) / 86_400_000);
}

function pearson(xs: number[], ys: number[]): number | null {
  const n = Math.min(xs.length, ys.length);
  if (n < MIN_PAIRS) return null;
  let sumX = 0;
  let sumY = 0;
  for (let i = 0; i < n; i++) {
    sumX += xs[i];
    sumY += ys[i];
  }
  const meanX = sumX / n;
  const meanY = sumY / n;
  let num = 0;
  let dx = 0;
  let dy = 0;
  for (let i = 0; i < n; i++) {
    const a = xs[i] - meanX;
    const b = ys[i] - meanY;
    num += a * b;
    dx += a * a;
    dy += b * b;
  }
  if (dx === 0 || dy === 0) return null;
  const value = num / Math.sqrt(dx * dy);
  return Number.isFinite(value) ? Math.max(-1, Math.min(1, value)) : null;
}

/**
 * Pearson r of this series against Buffett on the selected range.
 * Each Buffett print is paired with the latest other-series print on or
 * before that day, within 120 days. Needs three shared prints.
 */
export function correlationWithReference(
  reference: SeriesPoint[],
  series: SeriesPoint[]
): number | null {
  if (reference.length < MIN_PAIRS || series.length < MIN_PAIRS) return null;
  const xs: number[] = [];
  const ys: number[] = [];
  let index = 0;
  for (const ref of reference) {
    while (index + 1 < series.length && series[index + 1].date <= ref.date) {
      index++;
    }
    const sample = series[index];
    if (!sample || sample.date > ref.date) continue;
    if (daysBetween(sample.date, ref.date) > MAX_GAP_DAYS) continue;
    xs.push(ref.value);
    ys.push(sample.value);
  }
  return pearson(xs, ys);
}

function cutoffDay(range: RangeWord, fromDay?: string): string {
  const years = range === "1Y" ? 1 : 5;
  const base = fromDay ? new Date(`${fromDay}T00:00:00Z`) : new Date();
  if (fromDay) {
    base.setUTCFullYear(base.getUTCFullYear() - years);
    const month = String(base.getUTCMonth() + 1).padStart(2, "0");
    const day = String(base.getUTCDate()).padStart(2, "0");
    return `${base.getUTCFullYear()}-${month}-${day}`;
  }
  base.setFullYear(base.getFullYear() - years);
  const month = String(base.getMonth() + 1).padStart(2, "0");
  const day = String(base.getDate()).padStart(2, "0");
  return `${base.getFullYear()}-${month}-${day}`;
}

function todayDay(): string {
  const now = new Date();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${now.getFullYear()}-${month}-${day}`;
}

/** Target visible span for a range preset button on the full-history chart. */
export function presetSpan(
  range: RangeWord,
  fullSpan: OverlaySpan | null,
  today = todayDay()
): OverlaySpan | null {
  if (!fullSpan) return null;
  if (range === "ALL") return fullSpan;
  const rawFrom = cutoffDay(range, today);
  const from = rawFrom < fullSpan.from ? fullSpan.from : rawFrom;
  if (from >= fullSpan.to) return fullSpan;
  return { from, to: fullSpan.to };
}

/**
 * Which range preset (if any) matches the chart's currently visible time span.
 * Returns null when zoomed or panned into a custom window.
 */
export function matchPresetRange(
  visible: OverlaySpan | null,
  fullSpan: OverlaySpan | null,
  today = todayDay()
): RangeWord | null {
  if (!visible || !fullSpan) return "ALL";
  const fullDays = Math.max(1, daysBetween(fullSpan.from, fullSpan.to));
  const leftGap = Math.max(0, daysBetween(fullSpan.from, visible.from));
  const rightGap = Math.max(0, daysBetween(visible.to, fullSpan.to));
  const allTolerance = Math.max(10, Math.min(90, Math.round(fullDays * 0.015)));
  if (leftGap <= allTolerance && rightGap <= allTolerance) {
    return "ALL";
  }

  const endGap = Math.abs(daysBetween(visible.to, fullSpan.to));
  if (endGap <= 14) {
    const start1Y = cutoffDay("1Y", today);
    if (Math.abs(daysBetween(start1Y, visible.from)) <= 16) {
      return "1Y";
    }
  }
  if (endGap <= 25) {
    const start5Y = cutoffDay("5Y", today);
    if (Math.abs(daysBetween(start5Y, visible.from)) <= 45) {
      return "5Y";
    }
  }
  return null;
}

/** Points strictly inside [window.from, window.to]. */
function pointsInWindow(points: SeriesPoint[], window: OverlaySpan): SeriesPoint[] {
  if (points.length === 0) return [];
  return points.filter((point) => point.date >= window.from && point.date <= window.to);
}

/** Real prints inside [window.from, window.to], plus the last print strictly before it. */
function pairsInWindow(points: SeriesPoint[], window: OverlaySpan): SeriesPoint[] {
  if (points.length === 0) return [];
  let prior: SeriesPoint | null = null;
  const inRange: SeriesPoint[] = [];
  for (const point of points) {
    if (point.date < window.from) {
      prior = point;
    } else if (point.date <= window.to) {
      inRange.push(point);
    } else {
      break;
    }
  }
  return prior ? [prior, ...inRange] : inRange;
}

/**
 * Recompute legend Pearson correlations and sort order for an arbitrary visible window.
 * Keeps Buffett first, then sorts remaining receipts by correlation (highest first).
 */
export function legendForWindow(
  legend: OverlayEntry[],
  series: SeriesMap,
  window: OverlaySpan | null
): OverlayEntry[] {
  if (!window || legend.length === 0) return legend;
  const reference = pointsInWindow(series.buffett_indicator ?? [], window);
  const recomputed = legend.map((entry) => {
    const metric = receiptBySlug(entry.slug).metric;
    const correlation =
      entry.slug === "buffett"
        ? reference.length >= 2
          ? 1
          : null
        : reference.length >= MIN_PAIRS
          ? correlationWithReference(reference, pairsInWindow(series[metric] ?? [], window))
          : null;
    return {
      entry: correlation === entry.correlation ? entry : { ...entry, correlation },
      correlation,
      index: RECEIPT_ORDER.get(entry.slug) ?? 0,
    };
  });

  const buffett = recomputed.find((row) => row.entry.slug === "buffett") ?? null;
  const others = recomputed
    .filter((row) => row.entry.slug !== "buffett")
    .sort(byCorrelation)
    .map((row) => row.entry);
  return buffett ? [buffett.entry, ...others] : others;
}

/**
 * Drawn line value on `day`, linearly interpolated between adjacent real prints
 * and held flat across `held`. Returns null when the series does not cover `day`.
 */
export function interpolatedValueOn(
  points: SeriesPoint[],
  held: SeriesPoint[],
  day: string
): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return null;
  if (points.length === 0) {
    const start = held[0];
    const end = held.at(-1);
    if (start && end && day >= start.date && day <= end.date) return start.value;
    return null;
  }
  if (day < points[0].date) return null;
  const last = points[points.length - 1];
  if (day >= last.date) {
    if (day === last.date) return last.value;
    const heldEnd = held.at(-1);
    if (held.length >= 2 && heldEnd && day <= heldEnd.date) {
      return held[0].value;
    }
    return null;
  }
  let lo = 0;
  let hi = points.length - 1;
  let hit = 0;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (points[mid].date <= day) {
      hit = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  const left = points[hit];
  if (left.date === day) return left.value;
  const right = points[hit + 1];
  if (!right) return left.value;
  const span = daysBetween(left.date, right.date);
  const elapsed = daysBetween(left.date, day);
  const t = span > 0 ? Math.max(0, Math.min(1, elapsed / span)) : 0;
  return left.value + (right.value - left.value) * t;
}

/** Right-edge tag value and draw-scale position at the visible right boundary `day`. */
export function edgeReadingAt(
  line: OverlayEntry,
  day: string
): { drawValue: number; label: string } | null {
  const heldUntil = line.held.at(-1)?.date ?? null;
  const realValue = valueOn(line.actual, day, heldUntil);
  if (realValue == null) return null;
  const drawValue = interpolatedValueOn(line.points, line.held, day);
  if (drawValue == null || !Number.isFinite(drawValue)) return null;
  return {
    drawValue,
    label: stickerNumber(receiptBySlug(line.slug).metric, realValue),
  };
}

/** Compact visible span label for custom-zoomed ranges, e.g. "Mar '20 – Nov '22". */
export function formatWindowLabel(window: OverlaySpan): string {
  const fromMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(window.from);
  const toMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(window.to);
  if (!fromMatch || !toMatch) return `${window.from} – ${window.to}`;
  const fromMonth = MONTHS[Number(fromMatch[2]) - 1];
  const toMonth = MONTHS[Number(toMatch[2]) - 1];
  if (!fromMonth || !toMonth) return `${window.from} – ${window.to}`;
  const fromYr = fromMatch[1].slice(2);
  const toYr = toMatch[1].slice(2);
  if (fromMatch[1] === toMatch[1]) {
    if (fromMatch[2] === toMatch[2]) {
      return `${fromMonth} ${Number(fromMatch[3])} – ${Number(toMatch[3])}, '${toYr}`;
    }
    return `${fromMonth} – ${toMonth} '${toYr}`;
  }
  return `${fromMonth} '${fromYr} – ${toMonth} '${toYr}`;
}

export interface SelectionDelta {
  from: string;
  to: string;
  dateLabel: string;
  seriesSlug: ReceiptSlug | null;
  seriesName: string | null;
  seriesColor: string | null;
  changeLabel: string | null;
  direction: "up" | "down" | "flat" | null;
}

/** Precise start-to-end date span for a drag-select box readout. */
export function formatSelectionDates(from: string, to: string): string {
  const start = from <= to ? from : to;
  const end = from <= to ? to : from;
  const fromMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(start);
  const toMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(end);
  if (!fromMatch || !toMatch) return `${start} – ${end}`;
  const fromMonth = MONTHS[Number(fromMatch[2]) - 1];
  const toMonth = MONTHS[Number(toMatch[2]) - 1];
  if (!fromMonth || !toMonth) return `${start} – ${end}`;
  const fromDay = Number(fromMatch[3]);
  const toDay = Number(toMatch[3]);
  const fromYr = fromMatch[1].slice(2);
  const toYr = toMatch[1].slice(2);
  if (fromMatch[1] === toMatch[1]) {
    if (fromMatch[2] === toMatch[2]) {
      return `${fromMonth} ${fromDay} – ${toDay}, '${toYr}`;
    }
    return `${fromMonth} ${fromDay} – ${toMonth} ${toDay}, '${toYr}`;
  }
  return `${fromMonth} ${fromDay} '${fromYr} – ${toMonth} ${toDay} '${toYr}`;
}

/**
 * Date span and percentage (or pp for 10Y-2Y spread) change across a drag-selected
 * range for the focused visible series.
 */
export function selectionDelta(
  lines: OverlayEntry[],
  focus: ReceiptSlug | null,
  fromDay: string,
  toDay: string,
  hidden?: ReadonlySet<ReceiptSlug>
): SelectionDelta {
  const from = fromDay <= toDay ? fromDay : toDay;
  const to = fromDay <= toDay ? toDay : fromDay;
  const dateLabel = formatSelectionDates(from, to);

  const isVisible = (line: OverlayEntry) => !hidden?.has(line.slug);
  const target =
    (focus ? lines.find((line) => line.slug === focus && isVisible(line)) : undefined) ??
    lines.find((line) => line.slug === "buffett" && isVisible(line)) ??
    [...lines].reverse().find(isVisible) ??
    null;

  if (!target) {
    return {
      from,
      to,
      dateLabel,
      seriesSlug: null,
      seriesName: null,
      seriesColor: null,
      changeLabel: null,
      direction: null,
    };
  }

  const heldUntil = target.held.at(-1)?.date ?? null;
  const startVal = valueOn(target.actual, from, heldUntil);
  const endVal = valueOn(target.actual, to, heldUntil);
  let changeLabel: string | null = null;
  let direction: "up" | "down" | "flat" | null = null;

  if (startVal != null && endVal != null) {
    const diff = endVal - startVal;
    if (target.slug === "yield" || target.slug === "wages-gdp") {
      const decimals = target.slug === "wages-gdp" ? 1 : 2;
      const epsilon = target.slug === "wages-gdp" ? 0.05 : 0.005;
      const rounded = Math.abs(diff) < epsilon ? 0 : diff;
      direction = rounded === 0 ? "flat" : rounded > 0 ? "up" : "down";
      const sign = rounded > 0 ? "+" : rounded < 0 ? "-" : "";
      changeLabel = `${sign}${Math.abs(rounded).toFixed(decimals)}pp`;
    } else if (startVal > 0) {
      const pct = (diff / startVal) * 100;
      const rounded = Math.abs(pct) < 0.05 ? 0 : pct;
      direction = rounded === 0 ? "flat" : rounded > 0 ? "up" : "down";
      const abs = Math.abs(rounded);
      const formatted =
        abs >= 1000
          ? Math.round(abs).toLocaleString("en-US")
          : abs >= 100
            ? abs.toFixed(0)
            : abs.toFixed(1);
      const sign = rounded > 0 ? "+" : rounded < 0 ? "-" : "";
      changeLabel = `${sign}${formatted}%`;
    }
  }

  return {
    from,
    to,
    dateLabel,
    seriesSlug: target.slug,
    seriesName: target.name,
    seriesColor: target.color,
    changeLabel,
    direction,
  };
}

/**
 * Points inside the selected range. A series that printed before the window
 * starts at the left edge with that earlier print.
 * Correlation keeps using the real prints only.
 */
function lineOnRange(points: SeriesPoint[], range: RangeWord): SeriesPoint[] {
  if (range === "ALL" || points.length === 0) return points;
  const inRange = filterByRange(points, range);
  const start = cutoffDay(range);
  const prior = [...points].reverse().find((point) => point.date < start);
  const line = [...inRange];
  if (prior && line[0]?.date !== start) {
    line.unshift({ date: start, value: prior.value });
  }
  return line;
}

/** Mean of the prints in the `days` calendar days ending on each point. */
export function trailingMean(points: SeriesPoint[], days: number): SeriesPoint[] {
  const out: SeriesPoint[] = [];
  const windowMs = days * 86_400_000;
  let start = 0;
  let sum = 0;
  for (let i = 0; i < points.length; i++) {
    sum += points[i].value;
    const end = Date.parse(points[i].date.slice(0, 10));
    while (start < i && end - Date.parse(points[start].date.slice(0, 10)) >= windowMs) {
      sum -= points[start].value;
      start++;
    }
    out.push({ date: points[i].date, value: sum / (i - start + 1) });
  }
  return out;
}

/** Flat segment from the last drawn point to `today`, on the 0–100 scale. */
function heldTail(normalized: SeriesPoint[], today: string): SeriesPoint[] {
  const last = normalized.at(-1);
  if (!last) return [];
  const from = last.date.slice(0, 10);
  if (from >= today) return [];
  return [
    { date: from, value: last.value },
    { date: today, value: last.value },
  ];
}

/**
 * Real prints for pairing on the selected range, plus the last print before
 * it. A quarterly series has only two or three prints in a year; the earlier
 * one pairs with Buffett prints near the left edge, still within 120 days.
 */
function pairsOnRange(points: SeriesPoint[], range: RangeWord): SeriesPoint[] {
  if (range === "ALL" || points.length === 0) return points;
  const start = cutoffDay(range);
  const prior = [...points].reverse().find((point) => point.date < start);
  const inRange = filterByRange(points, range);
  return prior ? [prior, ...inRange] : inRange;
}

function byCorrelation(
  a: { correlation: number | null; index: number },
  b: { correlation: number | null; index: number }
): number {
  if (a.correlation == null && b.correlation == null) return a.index - b.index;
  if (a.correlation == null) return 1;
  if (b.correlation == null) return -1;
  if (a.correlation !== b.correlation) return b.correlation - a.correlation;
  return a.index - b.index;
}

/**
 * Legend order: Buffett first, then everyone else by correlation with Buffett
 * (highest first). Draw order is the reverse, with Buffett painted last.
 */
export function buildOverlay(
  series: SeriesMap,
  range: RangeWord,
  referenceColor: string
): { legend: OverlayEntry[]; draw: OverlayEntry[]; span: OverlaySpan | null } {
  const today = todayDay();
  const rows = RECEIPTS.map((receipt, index) => {
    const real = filterByRange(series[receipt.metric] ?? [], range);
    return {
      receipt,
      index,
      real,
      line: lineOnRange(series[receipt.metric] ?? [], range),
    };
  }).filter(
    (row) =>
      row.line.length >= 2 ||
      (row.line.length === 1 && row.line[0].date.slice(0, 10) < today)
  );

  const reference = rows.find((row) => row.receipt.slug === "buffett")?.real ?? [];

  const entries = rows.map((row) => {
    const slug = row.receipt.slug;
    const correlation =
      slug === "buffett"
        ? row.real.length >= 2
          ? 1
          : null
        : reference.length >= MIN_PAIRS
          ? correlationWithReference(
              reference,
              pairsOnRange(series[row.receipt.metric] ?? [], range)
            )
          : null;
    const points = percentOfRange(
      slug === "fear" ? trailingMean(row.line, FEAR_SMOOTH_DAYS) : row.line
    );
    const entry: OverlayEntry = {
      slug,
      name: row.receipt.name,
      color: slug === "buffett" ? referenceColor : RECEIPT_COLOR[slug],
      correlation,
      points,
      actual: row.line,
      held: heldTail(points, today),
    };
    return { entry, correlation, index: row.index };
  });

  const buffett = entries.find((row) => row.entry.slug === "buffett") ?? null;
  const others = entries
    .filter((row) => row.entry.slug !== "buffett")
    .sort(byCorrelation)
    .map((row) => row.entry);

  const legend = buffett ? [buffett.entry, ...others] : others;
  const draw = [...others].reverse();
  if (buffett) draw.push(buffett.entry);
  return { legend, draw, span: overlaySpan(legend, range, today) };
}

function overlaySpan(lines: OverlayEntry[], range: RangeWord, today: string): OverlaySpan | null {
  if (lines.length === 0) return null;
  if (range !== "ALL") return { from: cutoffDay(range), to: today };
  let from = today;
  for (const line of lines) {
    const first = line.points[0]?.date.slice(0, 10);
    if (first && first < from) from = first;
  }
  return from < today ? { from, to: today } : null;
}
