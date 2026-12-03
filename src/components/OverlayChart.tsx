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
import type { ReceiptSlug } from "@/lib/verdict";

interface Tip {
  day: string;
  label: string;
  left: number;
  top: number;
  rows: HoverReading[];
}

interface OverlayChartProps {
  lines: OverlayEntry[];
  focus: ReceiptSlug;
  span: OverlaySpan | null;
}

interface DrawnLine {
  slug: ReceiptSlug;
  solid: ISeriesApi<"Line"> | null;
  held: ISeriesApi<"Line"> | null;
}

export function OverlayChart({ lines, focus, span }: OverlayChartProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const seriesRef = useRef<DrawnLine[]>([]);
  const spanSeriesRef = useRef<ISeriesApi<"Line"> | null>(null);
  const focusRef = useRef(focus);
  const linesRef = useRef(lines);
  const tipDayRef = useRef<string | null>(null);
  const tipPointRef = useRef<{ x: number; y: number } | null>(null);
  const [tip, setTip] = useState<Tip | null>(null);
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
        },
        handleScroll: { mouseWheel: true, pressedMouseMove: true },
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
    const hideTip = () => {
      tipDayRef.current = null;
      tipPointRef.current = null;
      setTip((current) => (current == null ? current : null));
    };
    const onCrosshair = (param: MouseEventParams) => {
      const day = chartDay(param.time);
      const point = param.point;
      if (!day || !point || point.x < 0 || point.y < 0) {
        hideTip();
        return;
      }
      const rect = el.getBoundingClientRect();
      const snapped = chart.timeScale().timeToCoordinate(param.time as Time);
      const x = snapped == null ? point.x : snapped;
      const next = buildTip(linesRef.current, day, rect.left + x, rect.top + point.y);
      if (!next) {
        hideTip();
        return;
      }
      tipDayRef.current = day;
      tipPointRef.current = point;
      setTip(next);
    };
    const onRange = () => hideTip();
    chart.subscribeCrosshairMove(onCrosshair);
    chart.timeScale().subscribeVisibleTimeRangeChange(onRange);
    const observer = new ResizeObserver(() => {
      chart.applyOptions({
        width: el.clientWidth,
        height: el.clientHeight,
      });
    });
    observer.observe(el);

    return () => {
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
    setTip(buildTip(lines, day, rect.left + x, rect.top + point.y));
  }, [lines]);

  const label = lines.map((line) => line.name).join(", ");

  return (
    <div className="relative h-full w-full">
      <div
        ref={containerRef}
        className="h-full w-full"
        role="img"
        aria-label={label ? `Overlaid ${label}` : "Overlay"}
      />
      {tip && typeof document !== "undefined"
        ? createPortal(
            <div
              role="tooltip"
              data-overlay-tip=""
              data-date={tip.day}
              style={{ left: tip.left, top: tip.top }}
              className="pointer-events-none fixed z-[80] border border-[var(--wr-border)] bg-[var(--wr-panel)] px-2 py-1.5 font-mono text-[11px] leading-tight text-[var(--wr-fg)] shadow-lg"
            >
              <p className="text-[10px] text-[var(--wr-dim)]">{tip.label}</p>
              <ul className="mt-1">
                {tip.rows.map((row) => (
                  <li
                    key={row.slug}
                    className="flex items-baseline justify-between gap-3 whitespace-nowrap"
                  >
                    <span className="flex items-center gap-1.5">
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

function buildTip(lines: OverlayEntry[], day: string, anchorX: number, anchorY: number): Tip | null {
  const rows = hoverReadings(lines, day);
  if (rows.length === 0) return null;
  const width = 196;
  const height = 18 + rows.length * 16 + 14;
  let left = anchorX + 14;
  let top = anchorY - height - 10;
  const maxLeft = window.innerWidth - width - 8;
  const maxTop = window.innerHeight - height - 8;
  if (left > maxLeft) left = anchorX - width - 14;
  if (left < 8) left = 8;
  if (top < 8) top = anchorY + 16;
  if (top > maxTop) top = Math.max(8, maxTop);
  return { day, label: stickerDate(day), left, top, rows };
}

function lineWidth(line: OverlayEntry, focus: ReceiptSlug): LineWidth {
  if (line.slug === focus) return 3;
  if (line.slug === "buffett") return 2;
  return 1;
}

function lineColor(line: OverlayEntry, focus: ReceiptSlug): string {
  if (line.slug === focus) return withAlpha(line.color, 1);
  if (line.slug === "buffett") return withAlpha(line.color, 0.85);
  return withAlpha(line.color, 0.55);
}

function heldColor(line: OverlayEntry, focus: ReceiptSlug): string {
  if (line.slug === focus) return withAlpha(line.color, 0.7);
  if (line.slug === "buffett") return withAlpha(line.color, 0.5);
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
