"use client";

import { useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  ColorType,
  createChart,
  CrosshairMode,
  LineSeries,
  LineStyle,
  TrackingModeExitMode,
  type AutoscaleInfo,
  type IChartApi,
  type ISeriesApi,
  type LineWidth,
  type MouseEventParams,
  type Time,
} from "lightweight-charts";
import {
  chartDay,
  edgeReadingAt,
  hoverReadings,
  interpolatedValueOn,
  matchPresetRange,
  presetSpan,
  stickerDate,
  type HoverReading,
  type OverlayEntry,
  type OverlaySpan,
} from "@/lib/overlay";
import type { RangeWord, ReceiptSlug } from "@/lib/verdict";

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

export interface RangeCommand {
  range: RangeWord;
  nonce: number;
}

interface OverlayChartProps {
  lines: OverlayEntry[];
  focus: ReceiptSlug;
  span: OverlaySpan | null;
  rangeCommand: RangeCommand;
  onVisibleRangeChange?: (visible: OverlaySpan | null) => void;
  onTouchInspect?: (active: boolean) => void;
}

interface DrawnLine {
  slug: ReceiptSlug;
  solid: ISeriesApi<"Line"> | null;
  held: ISeriesApi<"Line"> | null;
}

type SavedView =
  | { mode: "preset"; range: RangeWord }
  | { mode: "custom"; window: OverlaySpan };

const PRICE_FORMAT = {
  type: "price" as const,
  precision: 6,
  minMove: 0.000001,
};

export function OverlayChart({
  lines,
  focus,
  span,
  rangeCommand,
  onVisibleRangeChange,
  onTouchInspect,
}: OverlayChartProps) {
  const wrapperRef = useRef<HTMLDivElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const tipRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const seriesRef = useRef<DrawnLine[]>([]);
  const spanSeriesRef = useRef<ISeriesApi<"Line"> | null>(null);
  const focusRef = useRef(focus);
  const linesRef = useRef(lines);
  const spanRef = useRef(span);
  const onVisibleRangeChangeRef = useRef(onVisibleRangeChange);
  const onTouchInspectRef = useRef(onTouchInspect);
  const tipDayRef = useRef<string | null>(null);
  const tipPointRef = useRef<{ x: number; y: number } | null>(null);
  const touchPinnedRef = useRef(false);
  const wasPinnedOnTouchStartRef = useRef(false);
  const isTouchInteractionRef = useRef(false);
  const lastTouchAtRef = useRef(0);
  const savedViewRef = useRef<SavedView>({ mode: "preset", range: rangeCommand.range });
  const lastAppliedNonceRef = useRef(-1);
  const programmaticRef = useRef(false);
  const programmaticFrameRef = useRef(0);
  const lastNotifiedKeyRef = useRef<string>("ALL");
  const [tip, setTip] = useState<Tip | null>(null);
  const [tags, setTags] = useState<EdgeTag[]>([]);
  const [dragging, setDragging] = useState(false);
  const placeTagsRef = useRef<() => void>(() => {});
  const applyPresetRef = useRef<(range: RangeWord) => void>(() => {});
  const restoreViewRef = useRef<() => void>(() => {});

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
    spanRef.current = span;
  }, [span]);

  useLayoutEffect(() => {
    onVisibleRangeChangeRef.current = onVisibleRangeChange;
  }, [onVisibleRangeChange]);

  useLayoutEffect(() => {
    onTouchInspectRef.current = onTouchInspect;
  }, [onTouchInspect]);

  useLayoutEffect(() => {
    onTouchInspectRef.current?.(Boolean(tip?.touch));
  }, [tip?.touch]);

  useLayoutEffect(() => {
    const el = containerRef.current;
    const wrapper = wrapperRef.current;
    if (!el || !wrapper) return;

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
          mode: CrosshairMode.Normal,
          vertLine: {
            visible: true,
            color: "#5a6d82",
            width: 1,
            style: LineStyle.Dashed,
            labelVisible: true,
            labelBackgroundColor: "#1a2332",
          },
          horzLine: { visible: false, labelVisible: false },
        },
        rightPriceScale: {
          visible: false,
          autoScale: true,
          scaleMargins: { top: 0.08, bottom: 0.06 },
        },
        leftPriceScale: { visible: false },
        overlayPriceScales: {
          scaleMargins: { top: 0.08, bottom: 0.06 },
        },
        timeScale: {
          borderColor: "#2d3e50",
          timeVisible: false,
          minBarSpacing: 0,
          maxBarSpacing: 120,
          rightOffset: 0,
          fixLeftEdge: true,
          fixRightEdge: true,
          lockVisibleTimeRangeOnResize: true,
        },
        handleScroll: {
          mouseWheel: true,
          pressedMouseMove: true,
          horzTouchDrag: true,
          vertTouchDrag: true,
        },
        handleScale: {
          axisPressedMouseMove: { time: true, price: false },
          axisDoubleClickReset: { time: false, price: false },
          mouseWheel: true,
          pinch: false,
        },
        kineticScroll: {
          mouse: true,
          touch: true,
        },
        trackingMode: {
          exitMode: TrackingModeExitMode.OnNextTap,
        },
      });
    } catch (error) {
      console.error(error);
      return;
    }

    chartRef.current = chart;
    let tagFrame = 0;
    let rangeFrame = 0;

    const placeTagsNow = () => {
      const plotHeight = el.clientHeight - chart.timeScale().height();
      const visible = chart.timeScale().getVisibleRange();
      const edgeDay = chartDay(visible?.to) ?? spanRef.current?.to ?? null;
      setTags(edgeTags(linesRef.current, seriesRef.current, plotHeight, edgeDay));
    };

    placeTagsRef.current = () => {
      cancelAnimationFrame(tagFrame);
      tagFrame = requestAnimationFrame(placeTagsNow);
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

    const markProgrammatic = () => {
      programmaticRef.current = true;
      cancelAnimationFrame(programmaticFrameRef.current);
      programmaticFrameRef.current = requestAnimationFrame(() => {
        programmaticRef.current = false;
      });
    };

    const setWindowClamped = (window: OverlaySpan) => {
      const full = spanRef.current;
      const from = full && window.from < full.from ? full.from : window.from;
      const to = full && window.to > full.to ? full.to : window.to;
      if (from < to) {
        chart.timeScale().setVisibleRange({ from: from as Time, to: to as Time });
      } else {
        chart.timeScale().fitContent();
      }
    };

    const emitVisibleWindow = (window: OverlaySpan | null) => {
      const key = window ? `${window.from}:${window.to}` : "ALL";
      if (lastNotifiedKeyRef.current === key) return;
      lastNotifiedKeyRef.current = key;
      onVisibleRangeChangeRef.current?.(window);
    };

    applyPresetRef.current = (range: RangeWord) => {
      markProgrammatic();
      hideTip(true);
      const full = spanRef.current;
      try {
        if (range === "ALL" || !full) {
          chart.timeScale().fitContent();
          savedViewRef.current = { mode: "preset", range: "ALL" };
          emitVisibleWindow(null);
        } else {
          const target = presetSpan(range, full);
          if (target && target.from < target.to) {
            setWindowClamped(target);
            savedViewRef.current = { mode: "preset", range };
            emitVisibleWindow(target);
          } else {
            chart.timeScale().fitContent();
            savedViewRef.current = { mode: "preset", range: "ALL" };
            emitVisibleWindow(null);
          }
        }
      } catch (error) {
        console.error(error);
      }
      placeTagsRef.current();
    };

    restoreViewRef.current = () => {
      markProgrammatic();
      const saved = savedViewRef.current;
      try {
        if (saved.mode === "custom") {
          setWindowClamped(saved.window);
        } else if (saved.range === "ALL" || !spanRef.current) {
          chart.timeScale().fitContent();
        } else {
          const target = presetSpan(saved.range, spanRef.current);
          if (target && target.from < target.to) {
            setWindowClamped(target);
          } else {
            chart.timeScale().fitContent();
          }
        }
      } catch (error) {
        console.error(error);
      }
      placeTagsRef.current();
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
      syncCrosshair(chart, spanSeriesRef.current, seriesRef.current, day);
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
      const isRecentTouch =
        isTouchInteractionRef.current || Date.now() - lastTouchAtRef.current < 500;
      const day = chartDay(param.time);
      const point = param.point;
      if (!day || !point || point.x < 0 || point.y < 0) {
        if (touchPinnedRef.current && !param.sourceEvent) return;
        hideTip();
        return;
      }
      const rect = el.getBoundingClientRect();
      const snapped = chart.timeScale().timeToCoordinate(param.time as Time);
      const x = snapped == null ? point.x : snapped;
      const next = buildTip(
        linesRef.current,
        day,
        rect.left + x,
        rect.top + point.y,
        isRecentTouch,
        rect
      );
      if (!next) {
        hideTip();
        return;
      }
      tipDayRef.current = day;
      tipPointRef.current = point;
      touchPinnedRef.current = isRecentTouch;
      setTip(next);
    };

    let pinch: {
      dist: number;
      midX: number;
      from: number;
      to: number;
      width: number;
    } | null = null;
    let lastPinchEndAt = 0;

    const onClick = (param: MouseEventParams) => {
      const isRecentTouch =
        isTouchInteractionRef.current || Date.now() - lastTouchAtRef.current < 500;
      if (!isRecentTouch) return;
      if (Date.now() - lastPinchEndAt < 250) return;
      if (wasPinnedOnTouchStartRef.current) {
        hideTip(true);
        return;
      }
      const point = param.point;
      if (!point || point.x < 0 || point.y < 0) return;
      const rect = el.getBoundingClientRect();
      showTouchTip(rect.left + point.x, rect.top + point.y);
    };

    const onResetAll = () => {
      applyPresetRef.current("ALL");
    };

    const onVisibleTimeRange = () => {
      hideTip();
      placeTagsRef.current();
      cancelAnimationFrame(rangeFrame);
      rangeFrame = requestAnimationFrame(() => {
        const visible = chart.timeScale().getVisibleRange();
        const from = chartDay(visible?.from);
        const to = chartDay(visible?.to);
        if (!from || !to) return;
        const window: OverlaySpan = { from, to };
        const matched = matchPresetRange(window, spanRef.current);
        if (!programmaticRef.current) {
          savedViewRef.current =
            matched === "ALL"
              ? { mode: "preset", range: "ALL" }
              : { mode: "custom", window };
        }
        emitVisibleWindow(matched === "ALL" ? null : window);
      });
    };

    const onVisibleLogicalRange = () => {
      placeTagsRef.current();
    };

    const beginPinch = (touches: TouchList) => {
      if (touches.length < 2) return;
      const dist = Math.hypot(
        touches[1].clientX - touches[0].clientX,
        touches[1].clientY - touches[0].clientY
      );
      if (dist < 8) return;
      const logical = chart.timeScale().getVisibleLogicalRange();
      if (!logical) return;
      const rect = el.getBoundingClientRect();
      pinch = {
        dist,
        midX: (touches[0].clientX + touches[1].clientX) / 2 - rect.left,
        from: logical.from,
        to: logical.to,
        width: Math.max(1, rect.width),
      };
    };

    const onTouchStartCapture = (event: TouchEvent) => {
      lastTouchAtRef.current = Date.now();
      isTouchInteractionRef.current = true;
      if (event.touches.length === 1) {
        wasPinnedOnTouchStartRef.current = touchPinnedRef.current;
        return;
      }
      if (event.touches.length === 2) {
        hideTip(true);
        beginPinch(event.touches);
        if (event.cancelable) event.preventDefault();
        event.stopPropagation();
      }
    };

    const onTouchMoveCapture = (event: TouchEvent) => {
      if (event.touches.length !== 2) return;
      if (!pinch) beginPinch(event.touches);
      if (pinch) {
        const dist = Math.hypot(
          event.touches[1].clientX - event.touches[0].clientX,
          event.touches[1].clientY - event.touches[0].clientY
        );
        const ratio = Math.max(0.05, Math.min(20, dist / pinch.dist));
        const rect = el.getBoundingClientRect();
        const midX = (event.touches[0].clientX + event.touches[1].clientX) / 2 - rect.left;
        const startSpan = pinch.to - pinch.from;
        const minSpan = Math.max(8, pinch.width / 120);
        const nextSpan = Math.max(minSpan, startSpan / ratio);
        const anchorFrac = Math.max(0, Math.min(1, pinch.midX / pinch.width));
        const anchorLogical = pinch.from + startSpan * anchorFrac;
        const panShift = ((pinch.midX - midX) / pinch.width) * nextSpan;
        const nextFrom = anchorLogical - nextSpan * anchorFrac + panShift;
        chart.timeScale().setVisibleLogicalRange({
          from: nextFrom,
          to: nextFrom + nextSpan,
        });
      }
      if (event.cancelable) event.preventDefault();
      event.stopPropagation();
    };

    const onTouchEndCapture = (event: TouchEvent) => {
      if (pinch && event.touches.length < 2) {
        pinch = null;
        lastPinchEndAt = Date.now();
      }
    };

    const onMouseMove = () => {
      if (Date.now() - lastTouchAtRef.current > 500) {
        isTouchInteractionRef.current = false;
      }
    };

    const onPointerDown = (event: PointerEvent) => {
      if (event.pointerType !== "mouse" || event.button !== 0) return;
      isTouchInteractionRef.current = false;
      setDragging(true);
      const endDrag = () => {
        setDragging(false);
        window.removeEventListener("pointerup", endDrag);
        window.removeEventListener("pointercancel", endDrag);
      };
      window.addEventListener("pointerup", endDrag);
      window.addEventListener("pointercancel", endDrag);
    };

    const onDocumentPointerDown = (event: PointerEvent) => {
      if (!touchPinnedRef.current) return;
      const target = event.target;
      if (!(target instanceof Node)) return;
      if (el.contains(target) || tipRef.current?.contains(target)) return;
      hideTip(true);
    };

    const preventSafariGesture = (event: Event) => {
      if (event.cancelable) event.preventDefault();
    };

    const preventOuterWheel = (event: WheelEvent) => {
      if (event.cancelable) event.preventDefault();
    };

    el.addEventListener("touchstart", onTouchStartCapture, { passive: false, capture: true });
    el.addEventListener("touchmove", onTouchMoveCapture, { passive: false, capture: true });
    el.addEventListener("touchend", onTouchEndCapture, { passive: true, capture: true });
    el.addEventListener("touchcancel", onTouchEndCapture, { passive: true, capture: true });
    el.addEventListener("mousemove", onMouseMove, { passive: true });
    el.addEventListener("pointerdown", onPointerDown);
    el.addEventListener("dblclick", onResetAll);
    el.addEventListener("gesturestart", preventSafariGesture, { passive: false });
    el.addEventListener("gesturechange", preventSafariGesture, { passive: false });
    wrapper.addEventListener("wheel", preventOuterWheel, { passive: false });
    document.addEventListener("pointerdown", onDocumentPointerDown);

    chart.subscribeCrosshairMove(onCrosshair);
    chart.subscribeClick(onClick);
    chart.subscribeDblClick(onResetAll);
    chart.timeScale().subscribeVisibleTimeRangeChange(onVisibleTimeRange);
    chart.timeScale().subscribeVisibleLogicalRangeChange(onVisibleLogicalRange);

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
      cancelAnimationFrame(tagFrame);
      cancelAnimationFrame(rangeFrame);
      cancelAnimationFrame(programmaticFrameRef.current);
      placeTagsRef.current = () => {};
      applyPresetRef.current = () => {};
      restoreViewRef.current = () => {};
      el.removeEventListener("touchstart", onTouchStartCapture, true);
      el.removeEventListener("touchmove", onTouchMoveCapture, true);
      el.removeEventListener("touchend", onTouchEndCapture, true);
      el.removeEventListener("touchcancel", onTouchEndCapture, true);
      el.removeEventListener("mousemove", onMouseMove);
      el.removeEventListener("pointerdown", onPointerDown);
      el.removeEventListener("dblclick", onResetAll);
      el.removeEventListener("gesturestart", preventSafariGesture);
      el.removeEventListener("gesturechange", preventSafariGesture);
      wrapper.removeEventListener("wheel", preventOuterWheel);
      document.removeEventListener("pointerdown", onDocumentPointerDown);
      observer.disconnect();
      chart.unsubscribeCrosshairMove(onCrosshair);
      chart.unsubscribeClick(onClick);
      chart.unsubscribeDblClick(onResetAll);
      chart.timeScale().unsubscribeVisibleTimeRangeChange(onVisibleTimeRange);
      chart.timeScale().unsubscribeVisibleLogicalRangeChange(onVisibleLogicalRange);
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
        color: "rgba(0, 0, 0, 0)",
        lineVisible: false,
        pointMarkersVisible: false,
        priceLineVisible: false,
        lastValueVisible: false,
        crosshairMarkerVisible: false,
        priceScaleId: "right",
        autoscaleInfoProvider: () => ({
          priceRange: { minValue: 0, maxValue: 100 },
        }),
      });
      try {
        frame.setData([
          { time: span.from as Time, value: 0 },
          { time: span.to as Time, value: 100 },
        ]);
      } catch (error) {
        console.error(error);
      }
      spanSeriesRef.current = frame;
    }

    for (const line of lines) {
      const focused = focusRef.current;
      const priceScaleId = line.slug;
      const drawn: DrawnLine = { slug: line.slug, solid: null, held: null };
      const autoscaleInfoProvider = (
        baseImplementation: () => AutoscaleInfo | null
      ): AutoscaleInfo | null => {
        const base = baseImplementation();
        const visible = chart.timeScale().getVisibleRange();
        const from = chartDay(visible?.from);
        const to = chartDay(visible?.to);
        if (!from || !to) return base;
        const leftVal = interpolatedValueOn(line.points, line.held, from);
        const rightVal = interpolatedValueOn(line.points, line.held, to);
        let min = base?.priceRange?.minValue ?? Infinity;
        let max = base?.priceRange?.maxValue ?? -Infinity;
        if (leftVal != null) {
          if (leftVal < min) min = leftVal;
          if (leftVal > max) max = leftVal;
        }
        if (rightVal != null) {
          if (rightVal < min) min = rightVal;
          if (rightVal > max) max = rightVal;
        }
        if (!Number.isFinite(min) || !Number.isFinite(max)) return base;
        return { priceRange: { minValue: min, maxValue: max } };
      };

      if (line.points.length >= 2) {
        drawn.solid = chart.addSeries(LineSeries, {
          color: lineColor(line, focused),
          lineWidth: lineWidth(line, focused),
          priceLineVisible: false,
          lastValueVisible: false,
          crosshairMarkerVisible: line.slug === focused,
          priceScaleId,
          priceFormat: PRICE_FORMAT,
          autoscaleInfoProvider,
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
          priceScaleId,
          priceFormat: PRICE_FORMAT,
          autoscaleInfoProvider: drawn.solid ? () => null : autoscaleInfoProvider,
        });
        setLine(drawn.held, line.held);
      }
      seriesRef.current.push(drawn);
    }

    restoreViewRef.current();
  }, [dataKey, lines, span, spanKey, stackKey]);

  useLayoutEffect(() => {
    if (lastAppliedNonceRef.current === rangeCommand.nonce) return;
    lastAppliedNonceRef.current = rangeCommand.nonce;
    applyPresetRef.current(rangeCommand.range);
  }, [rangeCommand.nonce, rangeCommand.range]);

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
    <div ref={wrapperRef} className="relative h-full w-full overflow-hidden overscroll-none">
      <div
        ref={containerRef}
        className={`h-full w-full touch-none select-none overscroll-none ${
          dragging ? "cursor-grabbing" : "cursor-crosshair"
        }`}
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
            data-edge-tag={tag.slug}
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
  anchor: ISeriesApi<"Line"> | null,
  drawn: DrawnLine[],
  day: string
) {
  const seriesApi =
    anchor ?? drawn.find((entry) => entry.solid || entry.held)?.solid ?? drawn[0]?.held;
  if (!seriesApi) return;
  try {
    chart.setCrosshairPosition(50, day as Time, seriesApi);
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

/** Real print per active line pinned at the right edge of the visible window. */
function edgeTags(
  lines: OverlayEntry[],
  drawn: DrawnLine[],
  height: number,
  edgeDay: string | null
): EdgeTag[] {
  if (height < 40 || !edgeDay) return [];
  const tags: EdgeTag[] = [];
  lines.forEach((line, index) => {
    const series = drawn[index];
    if (!series || series.slug !== line.slug) return;
    const reading = edgeReadingAt(line, edgeDay);
    if (!reading) return;
    const y = (series.solid ?? series.held)?.priceToCoordinate(reading.drawValue);
    if (y == null || !Number.isFinite(y)) return;
    tags.push({
      slug: line.slug,
      color: line.color,
      value: reading.label,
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
