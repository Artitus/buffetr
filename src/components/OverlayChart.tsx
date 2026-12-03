"use client";

import { useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  ColorType,
  createChart,
  LineSeries,
  LineStyle,
  type IChartApi,
  type ISeriesApi,
  type LineWidth,
  type MouseEventParams,
  type Time,
} from "lightweight-charts";
import {
  chartDay,
  hoverReadings,
  stickerDate,
  type HoverReading,
  type OverlayEntry,
  type OverlaySpan,
} from "@/lib/overlay";
import { receiptBySlug, stickerNumber, type ReceiptSlug } from "@/lib/verdict";

interface EdgeTag {
  slug: ReceiptSlug;
  color: string;
  value: string;
  y: number;
}

/** Row height for right-edge tags; they stack instead of overlapping. */
const TAG_GAP = 16;

interface Tip {
  day: string;
  label: string;
  left: number;
  top: number;
  width: number;
  twoCol: boolean;
  touch: boolean;
  rows: HoverReading[];
}

interface OverlayChartProps {
  lines: OverlayEntry[];
  focus: ReceiptSlug;
  span: OverlaySpan | null;
  onTouchInspect?: (active: boolean) => void;
}

interface DrawnLine {
  slug: ReceiptSlug;
  solid: ISeriesApi<"Line"> | null;
  held: ISeriesApi<"Line"> | null;
}

export function OverlayChart({
  lines,
  focus,
  span,
  onTouchInspect,
}: OverlayChartProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const tipRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const seriesRef = useRef<DrawnLine[]>([]);
  const spanSeriesRef = useRef<ISeriesApi<"Line"> | null>(null);
  const focusRef = useRef(focus);
  const linesRef = useRef(lines);
  const onTouchInspectRef = useRef(onTouchInspect);
  const tipDayRef = useRef<string | null>(null);
  const tipPointRef = useRef<{ x: number; y: number } | null>(null);
  const touchPinnedRef = useRef(false);
  const lastTouchAtRef = useRef(0);
  const [tip, setTip] = useState<Tip | null>(null);
  const [tags, setTags] = useState<EdgeTag[]>([]);
  const placeTagsRef = useRef<() => void>(() => {});
  const stackKey = lines.map((line) => line.slug).join(",");
  const dataKey = lines
    .map((line) => {
      const first = line.points[0];
      const last = line.points[line.points.length - 1];
      return `${line.slug}:${line.points.length}:${first?.date}:${last?.date}:${last?.value}:${line.held.at(-1)?.date}`;
    })
    .join("|");
  const spanKey = span ? `${span.from}:${span.to}` : "";

  useLayoutEffect(() => {
    focusRef.current = focus;
  }, [focus]);

  useLayoutEffect(() => {
    onTouchInspectRef.current = onTouchInspect;
  }, [onTouchInspect]);

  useLayoutEffect(() => {
    onTouchInspectRef.current?.(Boolean(tip?.touch));
  }, [tip?.touch]);

  useLayoutEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    let chart: IChartApi;
    try {
      chart = createChart(el, {
        layout: {
          background: { type: ColorType.Solid, color: "transparent" },
          textColor: "#8b9cb3",
          fontFamily: "var(--font-ibm-plex-mono), ui-monospace, monospace",
          attributionLogo: false,
        },
        grid: {
          vertLines: { color: "rgba(45, 62, 80, 0.35)" },
          horzLines: { color: "rgba(45, 62, 80, 0.35)" },
        },
        width: el.clientWidth,
        height: el.clientHeight,
        crosshair: {
          vertLine: { color: "#5a6d82", labelBackgroundColor: "#1a2332" },
          horzLine: { visible: false, labelVisible: false },
        },
        rightPriceScale: {
          visible: false,
          scaleMargins: { top: 0.08, bottom: 0.06 },
        },
        leftPriceScale: { visible: false },
        timeScale: {
          borderColor: "#2d3e50",
          timeVisible: false,
          minBarSpacing: 0,
          rightOffset: 0,
          fixLeftEdge: true,
          fixRightEdge: true,
        },
        handleScroll: {
          mouseWheel: true,
          pressedMouseMove: true,
          horzTouchDrag: false,
          vertTouchDrag: false,
        },
        handleScale: {
          axisPressedMouseMove: true,
          mouseWheel: true,
          pinch: true,
        },
      });
    } catch (error) {
      console.error(error);
      return;
    }

    chartRef.current = chart;
    let frame = 0;
    placeTagsRef.current = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const plotHeight = el.clientHeight - chart.timeScale().height();
        setTags(edgeTags(linesRef.current, seriesRef.current, plotHeight));
      });
    };
    const hideTip = (clearCrosshair = false) => {
      tipDayRef.current = null;
      tipPointRef.current = null;
      touchPinnedRef.current = false;
      setTip((current) => (current == null ? current : null));
      if (clearCrosshair) {
        try {
          chart.clearCrosshairPosition();
        } catch {
          /* ignore */
        }
      }
    };
    const showTouchTip = (clientX: number, clientY: number) => {
      const rect = el.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const localX = Math.max(0, Math.min(rect.width - 1, clientX - rect.left));
      const localY = Math.max(0, Math.min(rect.height - 1, clientY - rect.top));
      const day = resolveDayAtX(chart, localX, rect.width, linesRef.current);
      if (!day) {
        hideTip(true);
        return;
      }
      const snapped = chart.timeScale().timeToCoordinate(day as Time);
      const x = snapped == null ? localX : snapped;
      syncCrosshair(chart, seriesRef.current, linesRef.current, focusRef.current, day);
      const next = buildTip(
        linesRef.current,
        day,
        rect.left + x,
        rect.top + localY,
        true,
        rect
      );
      if (!next) {
        hideTip(true);
        return;
      }
      tipDayRef.current = day;
      tipPointRef.current = { x, y: localY };
      touchPinnedRef.current = true;
      setTip(next);
    };
    const onCrosshair = (param: MouseEventParams) => {
      if (Date.now() - lastTouchAtRef.current < 450) return;
      if (touchPinnedRef.current && !param.sourceEvent) return;
      const day = chartDay(param.time);
      const point = param.point;
      if (!day || !point || point.x < 0 || point.y < 0) {
        hideTip();
        return;
      }
      touchPinnedRef.current = false;
      const rect = el.getBoundingClientRect();
      const snapped = chart.timeScale().timeToCoordinate(param.time as Time);
      const x = snapped == null ? point.x : snapped;
      const next = buildTip(
        linesRef.current,
        day,
        rect.left + x,
        rect.top + point.y,
        false,
        rect
      );
      if (!next) {
        hideTip();
        return;
      }
      tipDayRef.current = day;
      tipPointRef.current = point;
      setTip(next);
    };
    const onRange = () => {
      hideTip();
      placeTagsRef.current();
    };

    let pinching = false;
    let touchState: {
      startX: number;
      startY: number;
      moved: boolean;
      wasPinned: boolean;
      prevX: number | null;
    } | null = null;

    const onTouchStart = (event: TouchEvent) => {
      lastTouchAtRef.current = Date.now();
      if (event.touches.length >= 2) {
        pinching = true;
        touchState = null;
        hideTip(true);
        return;
      }
      const touch = event.touches[0];
      if (!touch) return;
      pinching = false;
      touchState = {
        startX: touch.clientX,
        startY: touch.clientY,
        moved: false,
        wasPinned: touchPinnedRef.current,
        prevX: tipPointRef.current?.x ?? null,
      };
      showTouchTip(touch.clientX, touch.clientY);
    };

    const onTouchMove = (event: TouchEvent) => {
      lastTouchAtRef.current = Date.now();
      if (event.touches.length >= 2 || pinching) {
        pinching = true;
        hideTip(true);
        return;
      }
      const touch = event.touches[0];
      if (!touch) return;
      event.preventDefault();
      if (
        touchState &&
        Math.hypot(touch.clientX - touchState.startX, touch.clientY - touchState.startY) > 6
      ) {
        touchState.moved = true;
      }
      showTouchTip(touch.clientX, touch.clientY);
    };

    const onTouchEnd = (event: TouchEvent) => {
      lastTouchAtRef.current = Date.now();
      if (pinching) {
        if (event.touches.length === 0) pinching = false;
        return;
      }
      if (
        touchState &&
        !touchState.moved &&
        touchState.wasPinned &&
        touchState.prevX != null
      ) {
        const localX = touchState.startX - el.getBoundingClientRect().left;
        if (Math.abs(localX - touchState.prevX) < 18) {
          hideTip(true);
        }
      }
      touchState = null;
    };

    const onDocumentPointerDown = (event: PointerEvent) => {
      if (!touchPinnedRef.current) return;
      const target = event.target;
      if (!(target instanceof Node)) return;
      if (el.contains(target) || tipRef.current?.contains(target)) return;
      hideTip(true);
    };

    el.addEventListener("touchstart", onTouchStart, { passive: true });
    el.addEventListener("touchmove", onTouchMove, { passive: false });
    el.addEventListener("touchend", onTouchEnd, { passive: true });
    el.addEventListener("touchcancel", onTouchEnd, { passive: true });
    document.addEventListener("pointerdown", onDocumentPointerDown);

    chart.subscribeCrosshairMove(onCrosshair);
    chart.timeScale().subscribeVisibleTimeRangeChange(onRange);
    const observer = new ResizeObserver(() => {
      chart.applyOptions({
        width: el.clientWidth,
        height: el.clientHeight,
      });
      if (touchPinnedRef.current) hideTip(true);
      placeTagsRef.current();
    });
    observer.observe(el);

    return () => {
      cancelAnimationFrame(frame);
      placeTagsRef.current = () => {};
      el.removeEventListener("touchstart", onTouchStart);
      el.removeEventListener("touchmove", onTouchMove);
      el.removeEventListener("touchend", onTouchEnd);
      el.removeEventListener("touchcancel", onTouchEnd);
      document.removeEventListener("pointerdown", onDocumentPointerDown);
      observer.disconnect();
      chart.unsubscribeCrosshairMove(onCrosshair);
      chart.timeScale().unsubscribeVisibleTimeRangeChange(onRange);
      chart.remove();
      chartRef.current = null;
      seriesRef.current = [];
      spanSeriesRef.current = null;
    };
  }, []);

  useLayoutEffect(() => {
    const chart = chartRef.current;
    if (!chart) return;

    for (const drawn of seriesRef.current) {
      if (drawn.solid) chart.removeSeries(drawn.solid);
      if (drawn.held) chart.removeSeries(drawn.held);
    }
    seriesRef.current = [];
    if (spanSeriesRef.current) {
      chart.removeSeries(spanSeriesRef.current);
      spanSeriesRef.current = null;
    }

    if (span) {
      const frame = chart.addSeries(LineSeries, {
        visible: false,
        priceLineVisible: false,
        lastValueVisible: false,
        crosshairMarkerVisible: false,
        priceScaleId: "right",
      });
      try {
        frame.setData([{ time: span.from as Time }, { time: span.to as Time }]);
      } catch (error) {
        console.error(error);
      }
      spanSeriesRef.current = frame;
    }

    for (const line of lines) {
      const focused = focusRef.current;
      const drawn: DrawnLine = { slug: line.slug, solid: null, held: null };
      if (line.points.length >= 2) {
        drawn.solid = chart.addSeries(LineSeries, {
          color: lineColor(line, focused),
          lineWidth: lineWidth(line, focused),
          priceLineVisible: false,
          lastValueVisible: false,
          crosshairMarkerVisible: line.slug === focused,
          priceScaleId: "right",
        });
        setLine(drawn.solid, line.points);
      }
      if (line.held.length >= 2) {
        drawn.held = chart.addSeries(LineSeries, {
          color: heldColor(line, focused),
          lineWidth: lineWidth(line, focused),
          lineStyle: LineStyle.Dashed,
          priceLineVisible: false,
          lastValueVisible: false,
          crosshairMarkerVisible: false,
          priceScaleId: "right",
        });
        setLine(drawn.held, line.held);
      }
      seriesRef.current.push(drawn);
    }

    try {
      chart.timeScale().fitContent();
    } catch (error) {
      console.error(error);
    }
    placeTagsRef.current();
  }, [dataKey, lines, span, spanKey, stackKey]);

  useLayoutEffect(() => {
    lines.forEach((line, index) => {
      const drawn = seriesRef.current[index];
      if (!drawn || drawn.slug !== line.slug) return;
      drawn.solid?.applyOptions({
        color: lineColor(line, focus),
        lineWidth: lineWidth(line, focus),
        crosshairMarkerVisible: line.slug === focus,
      });
      drawn.held?.applyOptions({
        color: heldColor(line, focus),
        lineWidth: lineWidth(line, focus),
      });
    });
  }, [focus, lines]);

  useLayoutEffect(() => {
    linesRef.current = lines;
    const el = containerRef.current;
    const day = tipDayRef.current;
    const point = tipPointRef.current;
    if (!el || !day || !point) return;
    const rect = el.getBoundingClientRect();
    const snapped = chartRef.current?.timeScale().timeToCoordinate(day as Time) ?? null;
    const x = snapped == null ? point.x : snapped;
    setTip(
      buildTip(
        lines,
        day,
        rect.left + x,
        rect.top + point.y,
        touchPinnedRef.current,
        rect
      )
    );
  }, [lines]);

  const label = lines.map((line) => line.name).join(", ");

  return (
    <div className="relative h-full w-full overflow-hidden">
      <div
        ref={containerRef}
        className="h-full w-full touch-none select-none"
        role="img"
        aria-label={label ? `Overlaid ${label}` : "Overlay"}
      />
      <ul
        aria-hidden
        className="pointer-events-none absolute inset-y-0 right-1 z-[5] sm:right-2"
      >
        {tags.map((tag) => (
          <li
            key={tag.slug}
            style={{ top: tag.y, background: tag.color }}
            className={`absolute right-0 -translate-y-1/2 whitespace-nowrap rounded-sm px-1 font-mono text-[9px] font-semibold leading-[13px] tabular-nums text-[#070b10] sm:text-[10px] sm:leading-[14px] ${
              tag.slug === focus || tag.slug === "buffett"
                ? "z-10 opacity-100"
                : "opacity-65"
            }`}
          >
            {tag.value}
          </li>
        ))}
      </ul>
      {tip && typeof document !== "undefined"
        ? createPortal(
            <div
              ref={tipRef}
              role="tooltip"
              data-overlay-tip=""
              data-date={tip.day}
              onClick={
                tip.touch
                  ? () => {
                      tipDayRef.current = null;
                      tipPointRef.current = null;
                      touchPinnedRef.current = false;
                      setTip(null);
                      try {
                        chartRef.current?.clearCrosshairPosition();
                      } catch {
                        /* ignore */
                      }
                    }
                  : undefined
              }
              style={{ left: tip.left, top: tip.top, width: tip.width }}
              className={`fixed z-[80] rounded-sm border border-[var(--wr-border-bright)] bg-[var(--wr-panel)]/95 px-2 py-1.5 font-mono text-[11px] leading-tight text-[var(--wr-fg)] shadow-lg backdrop-blur-sm ${
                tip.touch ? "pointer-events-auto" : "pointer-events-none"
              }`}
            >
              <p className="text-[10px] text-[var(--wr-dim)]">{tip.label}</p>
              <ul
                className={
                  tip.twoCol
                    ? "mt-1 grid grid-cols-2 gap-x-3 gap-y-0.5 text-[10px]"
                    : "mt-1"
                }
              >
                {tip.rows.map((row) => (
                  <li
                    key={row.slug}
                    className="flex items-baseline justify-between gap-2 whitespace-nowrap sm:gap-3"
                  >
                    <span className="flex min-w-0 items-center gap-1.5">
                      <span
                        aria-hidden
                        className="size-1.5 shrink-0 rounded-full"
                        style={{ background: row.color }}
                      />
                      {row.name}
                    </span>
                    <span
                      className={`tabular-nums ${row.held ? "text-[var(--wr-dim)]" : ""}`}
                      title={row.held ? "Last print, held flat" : undefined}
                    >
                      {row.held ? `${row.value} ·held` : row.value}
                    </span>
                  </li>
                ))}
              </ul>
            </div>,
            document.body
          )
        : null}
    </div>
  );
}

function resolveDayAtX(
  chart: IChartApi,
  localX: number,
  width: number,
  lines: OverlayEntry[]
): string | null {
  const direct = chartDay(chart.timeScale().coordinateToTime(localX));
  if (direct) return direct;
  for (const offset of [6, -6, 14, -14, 28, -28]) {
    const clamped = Math.max(0, Math.min(width - 1, localX + offset));
    const probe = chartDay(chart.timeScale().coordinateToTime(clamped));
    if (probe) return probe;
  }
  const visible = chart.timeScale().getVisibleRange();
  if (visible) {
    const edge = localX < width / 2 ? visible.from : visible.to;
    const edgeDay = chartDay(edge);
    if (edgeDay) return edgeDay;
  }
  const first = lines[0];
  if (!first) return null;
  return localX < width / 2
    ? (first.points[0]?.date.slice(0, 10) ?? null)
    : (first.held.at(-1)?.date.slice(0, 10) ?? first.points.at(-1)?.date.slice(0, 10) ?? null);
}

function syncCrosshair(
  chart: IChartApi,
  drawn: DrawnLine[],
  lines: OverlayEntry[],
  focus: ReceiptSlug,
  day: string
) {
  const index = lines.findIndex((line) => line.slug === focus);
  const targetIndex = index >= 0 ? index : lines.length - 1;
  const targetLine = lines[targetIndex];
  const targetDrawn = drawn[targetIndex];
  const seriesApi = targetDrawn?.solid ?? targetDrawn?.held;
  if (!targetLine || !seriesApi) return;
  let value = 50;
  const pts = targetLine.points;
  for (let i = pts.length - 1; i >= 0; i--) {
    if (pts[i].date.slice(0, 10) <= day) {
      value = pts[i].value;
      break;
    }
  }
  try {
    chart.setCrosshairPosition(value, day as Time, seriesApi);
  } catch {
    /* ignore */
  }
}

function buildTip(
  lines: OverlayEntry[],
  day: string,
  anchorX: number,
  anchorY: number,
  touch: boolean,
  chartRect: DOMRect
): Tip | null {
  const rows = hoverReadings(lines, day);
  if (rows.length === 0) return null;
  const twoCol = window.innerHeight <= 500 && rows.length > 4;
  const width = twoCol
    ? Math.min(324, window.innerWidth - 16)
    : Math.min(204, window.innerWidth - 16);
  const rowLines = twoCol ? Math.ceil(rows.length / 2) : rows.length;
  const height = 18 + rowLines * (twoCol ? 15 : 16) + 14;
  const maxLeft = Math.max(8, window.innerWidth - width - 8);
  const maxTop = Math.max(8, window.innerHeight - height - 8);

  let left: number;
  let top: number;

  if (touch) {
    // Keep readout on the opposite side of the crosshair from the thumb so values stay readable.
    const onRightHalf = anchorX > window.innerWidth / 2;
    left = onRightHalf ? 8 : maxLeft;
    if (onRightHalf && left + width + 10 > anchorX) {
      left = Math.max(8, Math.min(maxLeft, anchorX - width - 12));
    } else if (!onRightHalf && anchorX + 10 > left) {
      left = Math.max(8, Math.min(maxLeft, anchorX + 12));
    }
    top = Math.max(8, Math.min(maxTop, chartRect.top + 6));
  } else {
    left = anchorX + 14;
    top = anchorY - height - 10;
    if (left > maxLeft) left = anchorX - width - 14;
    if (left < 8) left = 8;
    if (top < 8) top = anchorY + 16;
    if (top > maxTop) top = maxTop;
  }

  return { day, label: stickerDate(day), left, top, width, twoCol, touch, rows };
}

/** Last real print per line, pinned at the right edge where its line ends. */
function edgeTags(lines: OverlayEntry[], drawn: DrawnLine[], height: number): EdgeTag[] {
  if (height < 40) return [];
  const tags: EdgeTag[] = [];
  lines.forEach((line, index) => {
    const series = drawn[index];
    const last = line.points.at(-1);
    const real = line.actual.at(-1);
    if (!series || series.slug !== line.slug || !last || !real) return;
    const y = (series.solid ?? series.held)?.priceToCoordinate(last.value);
    if (y == null || !Number.isFinite(y)) return;
    tags.push({
      slug: line.slug,
      color: line.color,
      value: stickerNumber(receiptBySlug(line.slug).metric, real.value),
      y,
    });
  });
  if (tags.length === 0) return [];
  tags.sort((a, b) => a.y - b.y);
  const gap = Math.min(TAG_GAP, Math.max(12, Math.floor((height - 2) / tags.length)));
  const half = gap / 2;
  for (let i = 0; i < tags.length; i++) {
    const floor = i === 0 ? half : tags[i - 1].y + gap;
    tags[i].y = Math.max(tags[i].y, floor);
  }
  for (let i = tags.length - 1; i >= 0; i--) {
    const ceiling = i === tags.length - 1 ? height - half : tags[i + 1].y - gap;
    tags[i].y = Math.min(tags[i].y, ceiling);
  }
  for (const tag of tags) {
    tag.y = Math.max(half, Math.min(height - half, tag.y));
  }
  return tags;
}

function lineWidth(line: OverlayEntry, focus: ReceiptSlug): LineWidth {
  if (line.slug === focus) return 3;
  if (line.slug === "buffett") return 2;
  return 1;
}

function lineColor(line: OverlayEntry, focus: ReceiptSlug): string {
  if (line.slug === focus) return withAlpha(line.color, 1);
  if (line.slug === "buffett") return withAlpha(line.color, 0.85);
  if (line.slug === "fear") return withAlpha(line.color, 0.35);
  return withAlpha(line.color, 0.55);
}

function heldColor(line: OverlayEntry, focus: ReceiptSlug): string {
  if (line.slug === focus) return withAlpha(line.color, 0.7);
  if (line.slug === "buffett") return withAlpha(line.color, 0.5);
  if (line.slug === "fear") return withAlpha(line.color, 0.2);
  return withAlpha(line.color, 0.35);
}

function setLine(series: ISeriesApi<"Line">, points: { date: string; value: number }[]) {
  try {
    series.setData(
      points.map((point) => ({
        time: point.date.slice(0, 10) as Time,
        value: point.value,
      }))
    );
  } catch (error) {
    console.error(error);
  }
}

function withAlpha(hex: string, alpha: number): string {
  const raw = hex.replace("#", "");
  if (raw.length !== 6) return `rgba(232, 238, 246, ${alpha})`;
  const r = parseInt(raw.slice(0, 2), 16);
  const g = parseInt(raw.slice(2, 4), 16);
  const b = parseInt(raw.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}
