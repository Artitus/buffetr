import type { SeriesPoint } from "@/lib/series";
import { formatPeakMonth } from "@/lib/buffett-peaks";
import { stickerNumber, type ReceiptSlug } from "@/lib/verdict";

export interface HistoricalEra {
  id: string;
  label: string;
  shortLabel: string;
  from: string;
  to: string;
  /** Lower number = higher priority when resolving horizontal collisions on narrow viewports. */
  priority: number;
}

/**
 * Major US macroeconomic eras from 1929 to present (NBER contractions & structural turning windows).
 * Shown as subtle vertical shaded bands with collision-free labels on the chart.
 */
export const HISTORICAL_ERAS: readonly HistoricalEra[] = [
  {
    id: "depression",
    label: "Great Depression",
    shortLabel: "'29–'33",
    from: "1929-01-01",
    to: "1933-12-31",
    priority: 1,
  },
  {
    id: "wwii",
    label: "WWII",
    shortLabel: "WWII",
    from: "1941-12-01",
    to: "1945-09-02",
    priority: 2,
  },
  {
    id: "stagflation",
    label: "Late '60s–'70s",
    shortLabel: "'70s",
    from: "1969-10-01",
    to: "1975-03-31",
    priority: 3,
  },
  {
    id: "dotcom",
    label: "Dot-com",
    shortLabel: "'00",
    from: "2000-03-01",
    to: "2002-10-01",
    priority: 2,
  },
  {
    id: "gfc",
    label: "2008 GFC",
    shortLabel: "'08 GFC",
    from: "2007-12-01",
    to: "2009-06-30",
    priority: 1,
  },
  {
    id: "covid",
    label: "COVID-19",
    shortLabel: "'20",
    from: "2020-02-01",
    to: "2020-12-31",
    priority: 2,
  },
];

export interface EraBandInput {
  id: string;
  label: string;
  shortLabel: string;
  leftX: number;
  rightX: number;
  priority: number;
}

export interface EraBandLayout {
  id: string;
  left: number;
  width: number;
  label: string | null;
  labelLeft: number;
  labelWidth: number;
}

/**
 * Resolve pixel bands and non-overlapping bottom-rail era pills.
 * Every visible era always keeps its subtle vertical band; only crowded pills
 * drop gracefully on narrow/zoomed-out viewports by priority.
 */
export function resolveEraBands(
  inputs: readonly EraBandInput[],
  plotWidth: number,
  compact: boolean
): EraBandLayout[] {
  if (plotWidth <= 0 || inputs.length === 0) return [];
  const rightSafe = plotWidth - (compact ? 44 : 56);
  const pad = 4;

  const bands = inputs
    .map((item) => {
      const clampedLeft = Math.max(0, Math.min(plotWidth, Math.min(item.leftX, item.rightX)));
      const clampedRight = Math.max(0, Math.min(plotWidth, Math.max(item.leftX, item.rightX)));
      if (clampedRight <= 0 || clampedLeft >= plotWidth) return null;
      const width = Math.max(2, clampedRight - clampedLeft);
      const text = compact ? item.shortLabel : item.label;
      const labelWidth = Math.round(text.length * (compact ? 5.6 : 6.1) + 10);
      const center = clampedLeft + width / 2;
      const labelLeft = Math.max(
        pad,
        Math.min(rightSafe - labelWidth, Math.round(center - labelWidth / 2))
      );
      return {
        id: item.id,
        left: Math.round(clampedLeft),
        width: Math.round(width),
        text,
        labelLeft,
        labelWidth,
        priority: item.priority,
        fits: labelWidth <= rightSafe - pad,
      };
    })
    .filter((b): b is NonNullable<typeof b> => b !== null);

  // Place labels in priority order (lower priority number first) without horizontal collisions.
  const order = [...bands].sort((a, b) => a.priority - b.priority || a.left - b.left);
  const placedLabels: Array<{ left: number; right: number }> = [];
  const finalLeft = new Map<string, number>();
  const minGap = compact ? 5 : 8;

  for (const band of order) {
    if (!band.fits) continue;
    const candidates = [band.labelLeft];
    // Allow a small nudge right (up to 16px) so adjacent bands like '29–'33 and WWII can both read on mobile.
    for (const prev of placedLabels) {
      const nudged = prev.right + minGap;
      if (
        nudged > band.labelLeft &&
        nudged - band.labelLeft <= 16 &&
        nudged + band.labelWidth <= rightSafe
      ) {
        candidates.push(nudged);
      }
    }
    for (const left of candidates) {
      const right = left + band.labelWidth;
      const collides = placedLabels.some(
        (prev) => left < prev.right + minGap && right + minGap > prev.left
      );
      if (!collides) {
        placedLabels.push({ left, right });
        finalLeft.set(band.id, left);
        break;
      }
    }
  }

  return bands.map((band) => {
    const resolvedLeft = finalLeft.get(band.id);
    return {
      id: band.id,
      left: band.left,
      width: band.width,
      label: resolvedLeft != null ? band.text : null,
      labelLeft: resolvedLeft ?? band.labelLeft,
      labelWidth: band.labelWidth,
    };
  });
}

export interface TurningPoint {
  id: string;
  slug: ReceiptSlug;
  kind: "peak" | "trough";
  label: string;
  shortLabel: string;
  date: string;
  monthLabel: string;
  value: number;
  formattedValue: string;
  priority: number;
  /** Brief context shown on dedicated metric pages. */
  note: string;
}

function findExtremeInWindow(
  points: readonly SeriesPoint[],
  from: string,
  to: string,
  mode: "max" | "min"
): SeriesPoint | null {
  let best: SeriesPoint | null = null;
  for (const point of points) {
    if (!point || !Number.isFinite(point.value) || point.value <= 0) continue;
    const day = point.date.slice(0, 10);
    if (day < from || day > to) continue;
    if (
      !best ||
      (mode === "max" ? point.value > best.value : point.value < best.value)
    ) {
      best = { date: day, value: point.value };
    }
  }
  return best;
}

/**
 * Derive historical peak and trough turning points directly from the official
 * Wages-to-GDP (%) series (1929–present).
 */
export function computeWagesToGdpMarkers(
  points: readonly SeriesPoint[] | null | undefined
): TurningPoint[] {
  const safe = points ?? [];
  if (safe.length === 0) return [];

  const specs: Array<{
    id: string;
    kind: "peak" | "trough";
    mode: "max" | "min";
    from: string;
    to: string;
    label: string;
    shortLabel: string;
    priority: number;
    note: string;
  }> = [
    {
      id: "wg-depression",
      kind: "peak",
      mode: "max",
      from: "1929-01-01",
      to: "1934-12-31",
      label: "'32 Dep.",
      shortLabel: "'32",
      priority: 3,
      note: "Great Depression — corporate profits fell faster than payrolls",
    },
    {
      id: "wg-wwii",
      kind: "peak",
      mode: "max",
      from: "1940-01-01",
      to: "1946-12-31",
      label: "WWII peak",
      shortLabel: "WWII",
      priority: 1,
      note: "WWII mobilization — all-time record high wage share",
    },
    {
      id: "wg-1970",
      kind: "peak",
      mode: "max",
      from: "1966-01-01",
      to: "1974-12-31",
      label: "'70 peak",
      shortLabel: "'70",
      priority: 1,
      note: "Late-1960s/1970 post-war labor-share peak before secular decline",
    },
    {
      id: "wg-dotcom",
      kind: "peak",
      mode: "max",
      from: "1998-01-01",
      to: "2002-12-31",
      label: "Dot-com",
      shortLabel: "'01",
      priority: 2,
      note: "Dot-com boom peak as labor markets tightened and profits rolled over",
    },
    {
      id: "wg-gfc-trough",
      kind: "trough",
      mode: "min",
      from: "2008-01-01",
      to: "2015-12-31",
      label: "Post-GFC low",
      shortLabel: "'13",
      priority: 2,
      note: "Post-2008 GFC structural trough in US wage share",
    },
    {
      id: "wg-covid",
      kind: "peak",
      mode: "max",
      from: "2020-01-01",
      to: "2021-12-31",
      label: "COVID",
      shortLabel: "'20",
      priority: 2,
      note: "COVID-19 shock — Q2 2020 GDP dropped faster than aggregate payrolls",
    },
  ];

  const out: TurningPoint[] = [];
  for (const spec of specs) {
    const hit = findExtremeInWindow(safe, spec.from, spec.to, spec.mode);
    if (!hit) continue;
    out.push({
      id: spec.id,
      slug: "wages-gdp",
      kind: spec.kind,
      label: spec.label,
      shortLabel: spec.shortLabel,
      date: hit.date,
      monthLabel: formatPeakMonth(hit.date),
      value: hit.value,
      formattedValue: stickerNumber("wages_to_gdp", hit.value),
      priority: spec.priority,
      note: spec.note,
    });
  }

  // Record low across full history (if distinct from Post-GFC trough)
  const recordLow = findExtremeInWindow(safe, "1900-01-01", "2100-12-31", "min");
  if (recordLow && !out.some((item) => item.date === recordLow.date)) {
    const yr = recordLow.date.slice(2, 4);
    out.push({
      id: "wg-record-low",
      slug: "wages-gdp",
      kind: "trough",
      label: `'${yr} low`,
      shortLabel: `'${yr}`,
      date: recordLow.date,
      monthLabel: formatPeakMonth(recordLow.date),
      value: recordLow.value,
      formattedValue: stickerNumber("wages_to_gdp", recordLow.value),
      priority: 1,
      note: "All-time low in nominal US wages as a share of GDP since 1929",
    });
  }

  return out;
}

/**
 * Derive historical turning points directly from the official Total US Wages ($B) series.
 */
export function computeUsWagesMarkers(
  points: readonly SeriesPoint[] | null | undefined
): TurningPoint[] {
  const safe = points ?? [];
  if (safe.length === 0) return [];

  const specs: Array<{
    id: string;
    kind: "peak" | "trough";
    mode: "max" | "min";
    from: string;
    to: string;
    label: string;
    shortLabel: string;
    priority: number;
    note: string;
  }> = [
    {
      id: "wages-depression",
      kind: "trough",
      mode: "min",
      from: "1929-01-01",
      to: "1935-12-31",
      label: "'33 trough",
      shortLabel: "'33",
      priority: 1,
      note: "Great Depression nominal wage collapse (-42% from 1929)",
    },
    {
      id: "wages-wwii",
      kind: "peak",
      mode: "max",
      from: "1940-01-01",
      to: "1946-12-31",
      label: "WWII",
      shortLabel: "'45",
      priority: 2,
      note: "Wartime payroll peak before 1946 demobilization dip",
    },
    {
      id: "wages-gfc",
      kind: "trough",
      mode: "min",
      from: "2008-07-01",
      to: "2010-06-30",
      label: "GFC dip",
      shortLabel: "'09",
      priority: 2,
      note: "2008–2009 Great Recession nominal wage contraction",
    },
    {
      id: "wages-covid",
      kind: "trough",
      mode: "min",
      from: "2020-01-01",
      to: "2020-12-31",
      label: "COVID dip",
      shortLabel: "'20",
      priority: 2,
      note: "Q2 2020 pandemic lockdown payroll drop",
    },
  ];

  const out: TurningPoint[] = [];
  for (const spec of specs) {
    const hit = findExtremeInWindow(safe, spec.from, spec.to, spec.mode);
    if (!hit) continue;
    out.push({
      id: spec.id,
      slug: "wages",
      kind: spec.kind,
      label: spec.label,
      shortLabel: spec.shortLabel,
      date: hit.date,
      monthLabel: formatPeakMonth(hit.date),
      value: hit.value,
      formattedValue: `$${stickerNumber("us_wages", hit.value)}`,
      priority: spec.priority,
      note: spec.note,
    });
  }
  return out;
}

/**
 * Derive major historical peaks and troughs for the Buffett Indicator curve.
 * Preserves the canonical `dotcom` and `peak2021` IDs plus key troughs (`volcker-1982`, `gfc-2009`).
 */
export function computeBuffettTurningPoints(
  points: readonly SeriesPoint[] | null | undefined
): TurningPoint[] {
  const safe = points ?? [];
  if (safe.length === 0) return [];

  const specs: Array<{
    id: string;
    kind: "peak" | "trough";
    mode: "max" | "min";
    from: string;
    to: string;
    label: string;
    shortLabel: string;
    priority: number;
    note: string;
  }> = [
    {
      id: "volcker-1982",
      kind: "trough",
      mode: "min",
      from: "1974-01-01",
      to: "1983-12-31",
      label: "'82 low",
      shortLabel: "'82",
      priority: 3,
      note: "Secular bear-market trough at peak Volcker rates",
    },
    {
      id: "dotcom",
      kind: "peak",
      mode: "max",
      from: "1998-01-01",
      to: "2002-12-31",
      label: "Dot-com",
      shortLabel: "'00",
      priority: 1,
      note: "Dot-com bubble valuation peak",
    },
    {
      id: "gfc-2009",
      kind: "trough",
      mode: "min",
      from: "2008-01-01",
      to: "2009-12-31",
      label: "GFC low",
      shortLabel: "'09",
      priority: 2,
      note: "2008–2009 Global Financial Crisis equity trough",
    },
    {
      id: "peak2021",
      kind: "peak",
      mode: "max",
      from: "2020-01-01",
      to: "2022-12-31",
      label: "2021",
      shortLabel: "'21",
      priority: 1,
      note: "Post-COVID stimulus valuation peak",
    },
  ];

  const out: TurningPoint[] = [];
  for (const spec of specs) {
    const hit = findExtremeInWindow(safe, spec.from, spec.to, spec.mode);
    if (!hit) continue;
    out.push({
      id: spec.id,
      slug: "buffett",
      kind: spec.kind,
      label: spec.label,
      shortLabel: spec.shortLabel,
      date: hit.date,
      monthLabel: formatPeakMonth(hit.date),
      value: hit.value,
      formattedValue: `${Math.round(hit.value)}%`,
      priority: spec.priority,
      note: spec.note,
    });
  }
  return out;
}
