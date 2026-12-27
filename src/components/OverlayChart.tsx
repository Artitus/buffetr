"use client";

import { useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import {
  ColorType,
  createChart,
  CrosshairMode,
  LineSeries,
  LineStyle,
  type AutoscaleInfo,
  type IChartApi,
  type ISeriesApi,
  type LineWidth,
  type MouseEventParams,
  type Time,
} from "lightweight-charts";
import {
  BUFFETT_DEATH_DATE,
  BUFFETT_DEATH_LABEL,
  chartDay,
  edgeReadingAt,
  hoverReadings,
  interpolatedValueOn,
  matchPresetRange,
  presetSpan,
  resolveMarkerLayout,
  resolvePeakCallouts,
  selectionDelta,
  stickerDate,
  type HoverReading,
  type OverlayEntry,
  type OverlaySpan,
  type PeakCalloutInput,
  type PeakCalloutLayout,
  type SelectionDelta,
} from "@/lib/overlay";
import {
  HISTORICAL_ERAS,
  computeBuffettTurningPoints,
  computeUsWagesMarkers,
  computeWagesToGdpMarkers,
  resolveEraBands,
  type EraBandInput,
  type EraBandLayout,
  type TurningPoint,
} from "@/lib/historical-markers";
import type { RangeWord, ReceiptSlug } from "@/lib/verdict";

interface EdgeTag {
  slug: ReceiptSlug;
  color: string;
  value: string;
  y: number;
  hidden: boolean;
}

/** Row height for right-edge tags; they stack instead of overlapping. */
const TAG_GAP = 16;
const CLICK_HIT_RADIUS_PX = 14;
const DRAG_SELECT_THRESHOLD_PX = 10;
const TOUCH_MOVE_THRESHOLD_PX = 8;
const TOUCH_LONG_PRESS_MS = 380;
const TOUCH_MOUSE_GUARD_MS = 800;
const RANGE_THROTTLE_MS = 120;
const HINT_STORAGE_KEY = "buffetr:chart-drag-hint-v1";
const hintListeners = new Set<() => void>();

function subscribeHint(listener: () => void) {
  hintListeners.add(listener);
  return () => {
    hintListeners.delete(listener);
  };
}

function readHintVisible(): boolean {
  try {
    return window.localStorage.getItem(HINT_STORAGE_KEY) !== "1";
  } catch {
    return false;
  }
}

function readHintServer(): boolean {
  return false;
}

function markHintSeen() {
  try {
    window.localStorage.setItem(HINT_STORAGE_KEY, "1");
  } catch {
    /* storage unavailable */
  }
  for (const listener of hintListeners) listener();
}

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

interface SelectionOverlay {
  left: number;
  right: number;
  plotHeight: number;
  readoutX: number;
  delta: SelectionDelta | null;
  prompt?: string;
  touch?: boolean;
}

export interface RangeCommand {
  range: RangeWord;
  nonce: number;
}

interface OverlayChartProps {
  lines: OverlayEntry[];
  focus: ReceiptSlug | null;
  hoverFocused: boolean;
  hiddenSlugs: ReadonlySet<ReceiptSlug>;
  span: OverlaySpan | null;
  rangeCommand: RangeCommand;
  onVisibleRangeChange?: (visible: OverlaySpan | null) => void;
  onTouchInspect?: (active: boolean) => void;
  onHoverFocusChange?: (slug: ReceiptSlug | null) => void;
  onToggleLine?: (slug: ReceiptSlug) => void;
  onSoloLine?: (slug: ReceiptSlug) => void;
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
  hoverFocused,
  hiddenSlugs,
  span,
  rangeCommand,
  onVisibleRangeChange,
  onTouchInspect,
  onHoverFocusChange,
  onToggleLine,
  onSoloLine,
}: OverlayChartProps) {
  const wrapperRef = useRef<HTMLDivElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const tipRef = useRef<HTMLDivElement>(null);
  const hintRef = useRef<HTMLDivElement>(null);
  const mobileHintRef = useRef<HTMLDivElement>(null);
  const markerLineRef = useRef<HTMLDivElement>(null);
  const markerLabelRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const seriesRef = useRef<DrawnLine[]>([]);
  const spanSeriesRef = useRef<ISeriesApi<"Line"> | null>(null);
  const focusRef = useRef(focus);
  const hoverFocusedRef = useRef(hoverFocused);
  const hiddenRef = useRef(hiddenSlugs);
  const linesRef = useRef(lines);
  const spanRef = useRef(span);
  const onVisibleRangeChangeRef = useRef(onVisibleRangeChange);
  const onTouchInspectRef = useRef(onTouchInspect);
  const onHoverFocusChangeRef = useRef(onHoverFocusChange);
  const onToggleLineRef = useRef(onToggleLine);
  const onSoloLineRef = useRef(onSoloLine);
  const tipDayRef = useRef<string | null>(null);
  const tipPointRef = useRef<{ x: number; y: number } | null>(null);
  const touchPinnedRef = useRef(false);
  const isTouchInteractionRef = useRef(false);
  const lastTouchAtRef = useRef(0);
  const spaceHeldRef = useRef(false);
  const lastHoverSlugRef = useRef<ReceiptSlug | null>(null);
  const lastLineToggleRef = useRef<{ slug: ReceiptSlug; at: number } | null>(null);
  const savedViewRef = useRef<SavedView>({ mode: "preset", range: rangeCommand.range });
  const lastAppliedNonceRef = useRef(-1);
  const programmaticRef = useRef(false);
  const programmaticFrameRef = useRef(0);
  const lastNotifiedKeyRef = useRef<string>("ALL");
  const [tip, setTip] = useState<Tip | null>(null);
  const [tags, setTags] = useState<EdgeTag[]>([]);
  const [peakCallouts, setPeakCallouts] = useState<PeakCalloutLayout[]>([]);
  const [eraBands, setEraBands] = useState<{ plotHeight: number; items: EraBandLayout[] }>({
    plotHeight: 0,
    items: [],
  });
  const [selection, setSelection] = useState<SelectionOverlay | null>(null);
  const [panning, setPanning] = useState(false);
  const [spaceHeld, setSpaceHeld] = useState(false);
  const [hoveringLine, setHoveringLine] = useState(false);
  const showHint = useSyncExternalStore(subscribeHint, readHintVisible, readHintServer);
  const placeTagsRef = useRef<() => void>(() => {});
  const placeMarkerRef = useRef<() => void>(() => {});
  const applyPresetRef = useRef<(range: RangeWord) => void>(() => {});
  const restoreViewRef = useRef<() => void>(() => {});
  const hideTipRef = useRef<(clearCrosshair?: boolean) => void>(() => {});

  const stackKey = lines.map((line) => line.slug).join(",");
  const dataKey = lines
    .map((line) => {
      const first = line.points[0];
      const last = line.points[line.points.length - 1];
      return `${line.slug}:${line.points.length}:${first?.date}:${last?.date}:${last?.value}:${line.held.at(-1)?.date}`;
    })
    .join("|");
  const spanKey = span ? `${span.from}:${span.to}` : "";

  const dismissHint = markHintSeen;

  useLayoutEffect(() => {
    focusRef.current = focus;
    hoverFocusedRef.current = hoverFocused;
    hiddenRef.current = hiddenSlugs;
  }, [focus, hoverFocused, hiddenSlugs]);

  useLayoutEffect(() => {
    spanRef.current = span;
  }, [span]);

  useLayoutEffect(() => {
    onVisibleRangeChangeRef.current = onVisibleRangeChange;
    onTouchInspectRef.current = onTouchInspect;
    onHoverFocusChangeRef.current = onHoverFocusChange;
    onToggleLineRef.current = onToggleLine;
    onSoloLineRef.current = onSoloLine;
  }, [onHoverFocusChange, onSoloLine, onToggleLine, onTouchInspect, onVisibleRangeChange]);

  useLayoutEffect(() => {
    onTouchInspectRef.current?.(Boolean(tip?.touch || selection?.touch));
  }, [selection?.touch, tip?.touch]);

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
          horzTouchDrag: false,
          vertTouchDrag: false,
        },
        handleScale: {
          axisPressedMouseMove: { time: true, price: false },
          axisDoubleClickReset: { time: false, price: false },
          mouseWheel: true,
          pinch: false,
        },
        kineticScroll: {
          mouse: true,
          touch: false,
        },
      });
    } catch (error) {
      console.error(error);
      return;
    }

    chartRef.current = chart;
    let tagFrame = 0;
    let rangeFrame = 0;
    let rangeThrottleTimer: number | null = null;
    let lastRangeEmitAt = 0;

    const reportHoverFocus = (next: ReceiptSlug | null) => {
      const safe = next && !hiddenRef.current.has(next) ? next : null;
      if (lastHoverSlugRef.current === safe) return;
      lastHoverSlugRef.current = safe;
      onHoverFocusChangeRef.current?.(safe);
    };

    const placeMarkerNow = () => {
      const lineEl = markerLineRef.current;
      const labelEl = markerLabelRef.current;
      if (!lineEl || !labelEl) return;
      const width = el.clientWidth;
      const plotHeight = Math.max(0, el.clientHeight - chart.timeScale().height());
      const spanBounds = spanRef.current;
      if (
        width <= 0 ||
        plotHeight <= 0 ||
        (spanBounds &&
          (BUFFETT_DEATH_DATE < spanBounds.from || BUFFETT_DEATH_DATE > spanBounds.to))
      ) {
        lineEl.style.display = "none";
        labelEl.style.display = "none";
        lineEl.dataset.visible = "false";
        return;
      }

      const x = resolveDateX(chart, BUFFETT_DEATH_DATE, width);
      const measuredLabelWidth = labelEl.offsetWidth > 0 ? labelEl.offsetWidth : 88;
      const layout = resolveMarkerLayout(x, width, measuredLabelWidth);
      if (!layout) {
        lineEl.style.display = "none";
        labelEl.style.display = "none";
        lineEl.dataset.visible = "false";
        return;
      }

      lineEl.style.display = "block";
      lineEl.style.height = `${plotHeight}px`;
      lineEl.style.transform = `translate3d(${layout.lineX}px, 0, 0)`;
      lineEl.dataset.visible = "true";
      lineEl.dataset.eventX = String(Math.round(layout.lineX));

      labelEl.style.display = "block";
      const actualWidth = labelEl.offsetWidth > 0 ? labelEl.offsetWidth : measuredLabelWidth;
      const finalLayout =
        actualWidth !== measuredLabelWidth
          ? (resolveMarkerLayout(x, width, actualWidth) ?? layout)
          : layout;
      labelEl.style.transform = `translate3d(${Math.round(finalLayout.labelLeft)}px, 0, 0)`;
      labelEl.dataset.align = finalLayout.alignRight ? "left" : "right";
    };

    placeMarkerRef.current = placeMarkerNow;

    const placeTagsNow = () => {
      const width = el.clientWidth;
      const plotHeight = el.clientHeight - chart.timeScale().height();
      const visible = chart.timeScale().getVisibleRange();
      const edgeDay = chartDay(visible?.to) ?? spanRef.current?.to ?? null;
      const next = edgeTags(
        linesRef.current,
        seriesRef.current,
        hiddenRef.current,
        plotHeight,
        edgeDay
      );
      setTags((prev) => (sameEdgeTags(prev, next) ? prev : next));

      const nextPeaks = computePeakCallouts(
        chart,
        linesRef.current,
        seriesRef.current,
        hiddenRef.current,
        focusRef.current,
        width,
        plotHeight,
        chartDay(visible?.from),
        chartDay(visible?.to)
      );
      setPeakCallouts((prev) => (samePeakCallouts(prev, nextPeaks) ? prev : nextPeaks));

      const nextEras = computeEraBands(
        chart,
        width,
        plotHeight,
        chartDay(visible?.from),
        chartDay(visible?.to)
      );
      setEraBands((prev) =>
        prev.plotHeight === plotHeight && sameEraBands(prev.items, nextEras)
          ? prev
          : { plotHeight, items: nextEras }
      );
    };

    placeTagsRef.current = () => {
      cancelAnimationFrame(tagFrame);
      tagFrame = requestAnimationFrame(placeTagsNow);
    };

    const hideTip = (clearCrosshair = false) => {
      tipDayRef.current = null;
      tipPointRef.current = null;
      const wasTouch = touchPinnedRef.current;
      touchPinnedRef.current = false;
      setTip((current) => (current == null ? current : null));
      if (wasTouch) {
        reportHoverFocus(null);
      }
      if (clearCrosshair) {
        try {
          chart.clearCrosshairPosition();
        } catch {
          /* ignore */
        }
      }
    };
    hideTipRef.current = hideTip;

    const markProgrammatic = () => {
      programmaticRef.current = true;
      cancelAnimationFrame(programmaticFrameRef.current);
      programmaticFrameRef.current = requestAnimationFrame(() => {
        programmaticRef.current = false;
      });
    };

    const emitVisibleWindow = (window: OverlaySpan | null) => {
      const key = window ? `${window.from}:${window.to}` : "ALL";
      if (lastNotifiedKeyRef.current === key) return;
      lastNotifiedKeyRef.current = key;
      onVisibleRangeChangeRef.current?.(window);
    };

    const applyRangeWindow = (window: OverlaySpan | null, saveAs: SavedView) => {
      savedViewRef.current = saveAs;
      markProgrammatic();
      hideTip(true);
      try {
        if (!window) {
          chart.timeScale().fitContent();
        } else {
          chart.timeScale().setVisibleRange({
            from: window.from as Time,
            to: window.to as Time,
          });
        }
      } catch {
        try {
          chart.timeScale().fitContent();
        } catch {
          /* ignore */
        }
      }
      placeMarkerNow();
      placeTagsRef.current();
    };

    const zoomToSpan = (window: OverlaySpan) => {
      const ordered: OverlaySpan =
        window.from <= window.to ? window : { from: window.to, to: window.from };
      if (ordered.from === ordered.to) return;
      applyRangeWindow(ordered, { mode: "custom", window: ordered });
      const matched = matchPresetRange(ordered, spanRef.current);
      emitVisibleWindow(matched === "ALL" ? null : ordered);
    };

    const applyPreset = (range: RangeWord) => {
      if (range === "ALL") {
        applyRangeWindow(null, { mode: "preset", range: "ALL" });
        emitVisibleWindow(null);
        return;
      }
      const target = presetSpan(range, spanRef.current);
      applyRangeWindow(target, { mode: "preset", range });
      emitVisibleWindow(target);
    };

    applyPresetRef.current = applyPreset;

    restoreViewRef.current = () => {
      const saved = savedViewRef.current;
      if (saved.mode === "preset") {
        applyPreset(saved.range);
      } else {
        applyRangeWindow(saved.window, saved);
        emitVisibleWindow(saved.window);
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
      const nearest = nearestLineAtPoint(
        chart,
        seriesRef.current,
        linesRef.current,
        hiddenRef.current,
        localX,
        localY,
        rect.width,
        Number.POSITIVE_INFINITY,
        false
      );
      reportHoverFocus(nearest);
      const snapped = chart.timeScale().timeToCoordinate(day as Time);
      const x = snapped == null ? localX : snapped;
      syncCrosshair(chart, spanSeriesRef.current, seriesRef.current, day);
      const next = buildTip(
        linesRef.current,
        hiddenRef.current,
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

    const makeSelectionOverlay = (
      startX: number,
      curX: number,
      rect: DOMRect,
      prompt?: string,
      touch = false
    ): SelectionOverlay => {
      const plotHeight = Math.max(0, el.clientHeight - chart.timeScale().height());
      const left = Math.max(0, Math.min(rect.width, Math.min(startX, curX)));
      const right = Math.max(0, Math.min(rect.width, Math.max(startX, curX)));
      const fromDay = resolveDayAtX(chart, left, rect.width, linesRef.current);
      const toDay = resolveDayAtX(chart, right, rect.width, linesRef.current);
      const delta =
        fromDay && toDay
          ? selectionDelta(
              linesRef.current,
              focusRef.current,
              fromDay,
              toDay,
              hiddenRef.current
            )
          : null;
      const center = (left + right) / 2;
      const pad = Math.min(130, rect.width / 2 - 8);
      const readoutX = Math.max(pad, Math.min(rect.width - pad, center));
      return { left, right, plotHeight, readoutX, delta, prompt, touch };
    };

    let mouseSelecting = false;
    let isPanningMouse = false;

    const onCrosshair = (param: MouseEventParams) => {
      if (mouseSelecting || isPanningMouse) return;
      const isRecentTouch =
        isTouchInteractionRef.current ||
        Date.now() - lastTouchAtRef.current < TOUCH_MOUSE_GUARD_MS;
      if (isRecentTouch) return;
      const day = chartDay(param.time);
      const point = param.point;
      const plotHeight = Math.max(0, el.clientHeight - chart.timeScale().height());
      if (!day || !point || point.x < 0 || point.y < 0 || point.y > plotHeight) {
        hideTip();
        reportHoverFocus(null);
        setHoveringLine(false);
        return;
      }
      const rect = el.getBoundingClientRect();
      const nearestVisible = nearestLineAtPoint(
        chart,
        seriesRef.current,
        linesRef.current,
        hiddenRef.current,
        point.x,
        point.y,
        rect.width,
        Number.POSITIVE_INFINITY,
        false
      );
      reportHoverFocus(nearestVisible);
      const clickable = nearestLineAtPoint(
        chart,
        seriesRef.current,
        linesRef.current,
        hiddenRef.current,
        point.x,
        point.y,
        rect.width,
        CLICK_HIT_RADIUS_PX,
        true
      );
      setHoveringLine(clickable != null);

      const snapped = chart.timeScale().timeToCoordinate(param.time as Time);
      const x = snapped == null ? point.x : snapped;
      const next = buildTip(
        linesRef.current,
        hiddenRef.current,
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
      touchPinnedRef.current = false;
      setTip(next);
    };

    const onResetAll = () => {
      const recentToggle = lastLineToggleRef.current;
      if (recentToggle && Date.now() - recentToggle.at < 350) {
        lastLineToggleRef.current = null;
        onToggleLineRef.current?.(recentToggle.slug);
      }
      applyPresetRef.current("ALL");
    };

    const flushVisibleWindow = () => {
      if (rangeThrottleTimer != null) {
        window.clearTimeout(rangeThrottleTimer);
        rangeThrottleTimer = null;
      }
      cancelAnimationFrame(rangeFrame);
      const visible = chart.timeScale().getVisibleRange();
      const from = chartDay(visible?.from);
      const to = chartDay(visible?.to);
      if (!from || !to) return;
      const nextWindow: OverlaySpan = { from, to };
      const matched = matchPresetRange(nextWindow, spanRef.current);
      if (!programmaticRef.current) {
        savedViewRef.current =
          matched === "ALL"
            ? { mode: "preset", range: "ALL" }
            : { mode: "custom", window: nextWindow };
      }
      lastRangeEmitAt = Date.now();
      emitVisibleWindow(matched === "ALL" ? null : nextWindow);
    };

    const onVisibleTimeRange = () => {
      hideTip();
      placeMarkerNow();
      placeTagsRef.current();
      const activeGesture =
        pinch != null || touchGesture?.mode === "pan" || isPanningMouse;
      if (activeGesture) {
        const elapsed = Date.now() - lastRangeEmitAt;
        if (elapsed >= RANGE_THROTTLE_MS) {
          flushVisibleWindow();
        } else if (rangeThrottleTimer == null) {
          rangeThrottleTimer = window.setTimeout(
            flushVisibleWindow,
            RANGE_THROTTLE_MS - elapsed
          );
        }
        return;
      }
      cancelAnimationFrame(rangeFrame);
      rangeFrame = requestAnimationFrame(flushVisibleWindow);
    };

    const onVisibleLogicalRange = () => {
      placeMarkerNow();
      placeTagsRef.current();
    };

    let pinch: {
      dist: number;
      midX: number;
      from: number;
      to: number;
      width: number;
      left: number;
    } | null = null;
    let lastPinchEndAt = 0;

    interface TouchGesture {
      mode: "pending" | "pan" | "scroll" | "select";
      startX: number;
      startY: number;
      curX: number;
      curY: number;
      panOriginX: number;
      startFrom: number;
      startTo: number;
      rect: DOMRect;
      timer: number | null;
      wasPinned: boolean;
    }
    let touchGesture: TouchGesture | null = null;
    let lastTap: { x: number; y: number; at: number } | null = null;

    const cancelTouchGesture = () => {
      if (!touchGesture) return;
      if (touchGesture.timer != null) window.clearTimeout(touchGesture.timer);
      if (touchGesture.mode === "select") setSelection(null);
      touchGesture = null;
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
        left: rect.left,
      };
    };

    const isHintTarget = (target: EventTarget | null) =>
      target instanceof Node &&
      Boolean(
        hintRef.current?.contains(target) || mobileHintRef.current?.contains(target)
      );

    const onTouchStartCapture = (event: TouchEvent) => {
      if (isHintTarget(event.target)) {
        return;
      }
      lastTouchAtRef.current = Date.now();
      isTouchInteractionRef.current = true;
      if (event.touches.length === 2) {
        cancelTouchGesture();
        hideTip(true);
        beginPinch(event.touches);
        markHintSeen();
        if (event.cancelable) event.preventDefault();
        event.stopPropagation();
        return;
      }
      if (event.touches.length === 1) {
        event.stopPropagation();
        cancelTouchGesture();
        const t = event.touches[0];
        const rect = el.getBoundingClientRect();
        const localX = Math.max(0, Math.min(rect.width - 1, t.clientX - rect.left));
        const localY = Math.max(0, Math.min(rect.height - 1, t.clientY - rect.top));
        const logical = chart.timeScale().getVisibleLogicalRange();
        const gesture: TouchGesture = {
          mode: "pending",
          startX: localX,
          startY: localY,
          curX: localX,
          curY: localY,
          panOriginX: localX,
          startFrom: logical?.from ?? 0,
          startTo: logical?.to ?? 0,
          rect,
          timer: null,
          wasPinned: touchPinnedRef.current,
        };
        gesture.timer = window.setTimeout(() => {
          if (touchGesture !== gesture || gesture.mode !== "pending") return;
          gesture.mode = "select";
          gesture.timer = null;
          hideTip(true);
          try {
            navigator.vibrate?.(12);
          } catch {
            /* ignore */
          }
          setSelection(
            makeSelectionOverlay(
              gesture.startX,
              gesture.curX,
              gesture.rect,
              "Drag to zoom",
              true
            )
          );
        }, TOUCH_LONG_PRESS_MS);
        touchGesture = gesture;
      }
    };

    const onTouchMoveCapture = (event: TouchEvent) => {
      lastTouchAtRef.current = Date.now();
      if (event.touches.length === 2) {
        cancelTouchGesture();
        if (!pinch) beginPinch(event.touches);
        if (pinch) {
          const dist = Math.hypot(
            event.touches[1].clientX - event.touches[0].clientX,
            event.touches[1].clientY - event.touches[0].clientY
          );
          const ratio = Math.max(0.05, Math.min(20, dist / pinch.dist));
          const midX = (event.touches[0].clientX + event.touches[1].clientX) / 2 - pinch.left;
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
        return;
      }
      if (event.touches.length === 1 && touchGesture) {
        event.stopPropagation();
        if (touchGesture.mode === "scroll") return;
        const t = event.touches[0];
        const rect = touchGesture.rect;
        const localX = Math.max(0, Math.min(rect.width - 1, t.clientX - rect.left));
        const localY = Math.max(0, Math.min(rect.height - 1, t.clientY - rect.top));
        touchGesture.curX = localX;
        touchGesture.curY = localY;

        if (touchGesture.mode === "pending") {
          if (!event.cancelable) {
            if (touchGesture.timer != null) {
              window.clearTimeout(touchGesture.timer);
              touchGesture.timer = null;
            }
            touchGesture.mode = "scroll";
            return;
          }
          const dx = localX - touchGesture.startX;
          const dy = localY - touchGesture.startY;
          if (Math.hypot(dx, dy) >= TOUCH_MOVE_THRESHOLD_PX) {
            if (touchGesture.timer != null) {
              window.clearTimeout(touchGesture.timer);
              touchGesture.timer = null;
            }
            if (Math.abs(dy) > Math.abs(dx) * 1.25) {
              touchGesture.mode = "scroll";
              return;
            }
            touchGesture.mode = "pan";
            hideTip(true);
            markHintSeen();
            const liveLogical = chart.timeScale().getVisibleLogicalRange();
            if (liveLogical) {
              touchGesture.startFrom = liveLogical.from;
              touchGesture.startTo = liveLogical.to;
              touchGesture.panOriginX = touchGesture.startX;
            }
          }
        }

        if (touchGesture.mode === "pan") {
          if (event.cancelable) event.preventDefault();
          event.stopPropagation();
          const span = touchGesture.startTo - touchGesture.startFrom;
          if (span > 0) {
            const width = Math.max(1, rect.width);
            const deltaLogical =
              -((localX - touchGesture.panOriginX) / width) * span;
            const targetFrom = touchGesture.startFrom + deltaLogical;
            const targetTo = touchGesture.startTo + deltaLogical;
            chart.timeScale().setVisibleLogicalRange({
              from: targetFrom,
              to: targetTo,
            });
            // Re-anchor when clamped at left/right history edges so reversing
            // direction pans back immediately without a dead zone.
            const actual = chart.timeScale().getVisibleLogicalRange();
            if (actual && Math.abs(actual.from - targetFrom) > 0.05) {
              touchGesture.panOriginX = localX;
              touchGesture.startFrom = actual.from;
              touchGesture.startTo = actual.to;
            }
          }
        } else if (touchGesture.mode === "select") {
          if (event.cancelable) event.preventDefault();
          event.stopPropagation();
          setSelection(
            makeSelectionOverlay(touchGesture.startX, localX, rect, undefined, true)
          );
        }
      }
    };

    const onTouchEndCapture = (event: TouchEvent) => {
      lastTouchAtRef.current = Date.now();
      if (pinch && event.touches.length < 2) {
        event.stopPropagation();
        pinch = null;
        lastPinchEndAt = Date.now();
        flushVisibleWindow();
        return;
      }
      if (!touchGesture || event.touches.length > 0) return;
      event.stopPropagation();
      const finished = touchGesture;
      touchGesture = null;
      if (finished.timer != null) window.clearTimeout(finished.timer);
      if (finished.mode === "pan") {
        flushVisibleWindow();
        return;
      }
      if (finished.mode === "scroll") {
        return;
      }
      if (Date.now() - lastPinchEndAt < 250) {
        setSelection(null);
        return;
      }
      const rect = finished.rect;
      if (finished.mode === "select") {
        setSelection(null);
        if (Math.abs(finished.curX - finished.startX) >= 12) {
          const fromDay = resolveDayAtX(chart, finished.startX, rect.width, linesRef.current);
          const toDay = resolveDayAtX(chart, finished.curX, rect.width, linesRef.current);
          if (fromDay && toDay && fromDay !== toDay) {
            zoomToSpan({ from: fromDay, to: toDay });
            markHintSeen();
            return;
          }
        }
        showTouchTip(rect.left + finished.startX, rect.top + finished.startY);
        return;
      }
      const now = Date.now();
      if (
        lastTap &&
        now - lastTap.at < 320 &&
        Math.hypot(finished.startX - lastTap.x, finished.startY - lastTap.y) < 32
      ) {
        lastTap = null;
        hideTip(true);
        applyPresetRef.current("ALL");
        return;
      }
      lastTap = { x: finished.startX, y: finished.startY, at: now };
      if (
        finished.wasPinned &&
        tipPointRef.current &&
        Math.abs(finished.startX - tipPointRef.current.x) < 28
      ) {
        hideTip(true);
      } else {
        showTouchTip(rect.left + finished.startX, rect.top + finished.startY);
      }
    };

    const onTouchCancelCapture = () => {
      const wasActive = pinch != null || touchGesture?.mode === "pan";
      pinch = null;
      cancelTouchGesture();
      if (wasActive) flushVisibleWindow();
    };

    const onMouseMove = () => {
      if (Date.now() - lastTouchAtRef.current > TOUCH_MOUSE_GUARD_MS) {
        isTouchInteractionRef.current = false;
      }
    };

    const onMouseLeave = () => {
      if (mouseSelecting || isPanningMouse) return;
      reportHoverFocus(null);
      setHoveringLine(false);
    };

    let cleanupMouseDrag: (() => void) | null = null;

    const onMouseDownCapture = (event: MouseEvent) => {
      if (event.button !== 0) return;
      if (Date.now() - lastTouchAtRef.current < TOUCH_MOUSE_GUARD_MS) return;
      if (isHintTarget(event.target)) {
        return;
      }
      isTouchInteractionRef.current = false;

      const rect = el.getBoundingClientRect();
      const startX = event.clientX - rect.left;
      const startY = event.clientY - rect.top;
      const plotHeight = Math.max(0, el.clientHeight - chart.timeScale().height());
      if (startY >= plotHeight) return;

      if (event.shiftKey || spaceHeldRef.current) {
        isPanningMouse = true;
        setPanning(true);
        hideTip();
        markHintSeen();
        const endPan = () => {
          isPanningMouse = false;
          setPanning(false);
          flushVisibleWindow();
          window.removeEventListener("mouseup", endPan);
          window.removeEventListener("blur", endPan);
        };
        window.addEventListener("mouseup", endPan);
        window.addEventListener("blur", endPan);
        return;
      }

      event.stopPropagation();
      event.preventDefault();

      cleanupMouseDrag?.();
      const altKey = event.altKey;
      const detail = event.detail;
      let curX = startX;
      let selecting = false;

      const finish = () => {
        mouseSelecting = false;
        window.removeEventListener("mousemove", handleMove);
        window.removeEventListener("mouseup", handleUp);
        window.removeEventListener("keydown", handleKey);
        window.removeEventListener("blur", handleCancel);
        cleanupMouseDrag = null;
      };

      const handleCancel = () => {
        finish();
        setSelection(null);
      };

      const handleKey = (keyEvent: KeyboardEvent) => {
        if (keyEvent.key === "Escape") {
          handleCancel();
        }
      };

      const handleMove = (moveEvent: MouseEvent) => {
        const liveRect = el.getBoundingClientRect();
        curX = Math.max(0, Math.min(liveRect.width, moveEvent.clientX - liveRect.left));
        if (!altKey && !selecting && Math.abs(curX - startX) >= DRAG_SELECT_THRESHOLD_PX) {
          selecting = true;
          mouseSelecting = true;
          hideTip(true);
          reportHoverFocus(null);
          setHoveringLine(false);
        }
        if (selecting) {
          setSelection(makeSelectionOverlay(startX, curX, liveRect));
        }
      };

      const handleUp = () => {
        finish();
        if (selecting) {
          setSelection(null);
          const liveRect = el.getBoundingClientRect();
          const fromDay = resolveDayAtX(chart, startX, liveRect.width, linesRef.current);
          const toDay = resolveDayAtX(chart, curX, liveRect.width, linesRef.current);
          if (fromDay && toDay && fromDay !== toDay) {
            zoomToSpan({ from: fromDay, to: toDay });
            markHintSeen();
          }
          return;
        }
        const liveRect = el.getBoundingClientRect();
        const hit = nearestLineAtPoint(
          chart,
          seriesRef.current,
          linesRef.current,
          hiddenRef.current,
          startX,
          startY,
          liveRect.width,
          CLICK_HIT_RADIUS_PX,
          true
        );
        if (!hit) return;
        if (altKey) {
          onSoloLineRef.current?.(hit);
          markHintSeen();
        } else if (detail <= 1) {
          onToggleLineRef.current?.(hit);
          lastLineToggleRef.current = { slug: hit, at: Date.now() };
          markHintSeen();
        }
      };

      cleanupMouseDrag = handleCancel;
      window.addEventListener("mousemove", handleMove);
      window.addEventListener("mouseup", handleUp);
      window.addEventListener("keydown", handleKey);
      window.addEventListener("blur", handleCancel);
    };

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.code !== "Space") return;
      const target = event.target;
      if (
        target instanceof HTMLElement &&
        /^(INPUT|TEXTAREA|SELECT|BUTTON|A)$/.test(target.tagName)
      ) {
        return;
      }
      event.preventDefault();
      if (!spaceHeldRef.current) {
        spaceHeldRef.current = true;
        setSpaceHeld(true);
      }
    };

    const releaseSpace = () => {
      if (!spaceHeldRef.current) return;
      spaceHeldRef.current = false;
      setSpaceHeld(false);
    };

    const onKeyUp = (event: KeyboardEvent) => {
      if (event.code === "Space") releaseSpace();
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
    el.addEventListener("touchcancel", onTouchCancelCapture, { passive: true, capture: true });
    el.addEventListener("mousedown", onMouseDownCapture, { capture: true });
    el.addEventListener("mousemove", onMouseMove, { passive: true });
    el.addEventListener("mouseleave", onMouseLeave);
    el.addEventListener("dblclick", onResetAll);
    el.addEventListener("gesturestart", preventSafariGesture, { passive: false });
    el.addEventListener("gesturechange", preventSafariGesture, { passive: false });
    wrapper.addEventListener("wheel", preventOuterWheel, { passive: false });
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", releaseSpace);
    document.addEventListener("pointerdown", onDocumentPointerDown);

    chart.subscribeCrosshairMove(onCrosshair);
    chart.subscribeDblClick(onResetAll);
    chart.timeScale().subscribeVisibleTimeRangeChange(onVisibleTimeRange);
    chart.timeScale().subscribeVisibleLogicalRangeChange(onVisibleLogicalRange);

    const observer = new ResizeObserver(() => {
      chart.applyOptions({
        width: el.clientWidth,
        height: el.clientHeight,
      });
      if (touchPinnedRef.current) hideTip(true);
      placeMarkerNow();
      placeTagsRef.current();
    });
    observer.observe(el);

    return () => {
      cleanupMouseDrag?.();
      cancelTouchGesture();
      if (rangeThrottleTimer != null) window.clearTimeout(rangeThrottleTimer);
      cancelAnimationFrame(tagFrame);
      cancelAnimationFrame(rangeFrame);
      cancelAnimationFrame(programmaticFrameRef.current);
      placeTagsRef.current = () => {};
      placeMarkerRef.current = () => {};
      applyPresetRef.current = () => {};
      restoreViewRef.current = () => {};
      hideTipRef.current = () => {};
      el.removeEventListener("touchstart", onTouchStartCapture, true);
      el.removeEventListener("touchmove", onTouchMoveCapture, true);
      el.removeEventListener("touchend", onTouchEndCapture, true);
      el.removeEventListener("touchcancel", onTouchCancelCapture, true);
      el.removeEventListener("mousedown", onMouseDownCapture, true);
      el.removeEventListener("mousemove", onMouseMove);
      el.removeEventListener("mouseleave", onMouseLeave);
      el.removeEventListener("dblclick", onResetAll);
      el.removeEventListener("gesturestart", preventSafariGesture);
      el.removeEventListener("gesturechange", preventSafariGesture);
      wrapper.removeEventListener("wheel", preventOuterWheel);
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", releaseSpace);
      document.removeEventListener("pointerdown", onDocumentPointerDown);
      observer.disconnect();
      chart.unsubscribeCrosshairMove(onCrosshair);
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
        frame.setData(buildCalendarTimeline(span.from, span.to));
      } catch (error) {
        console.error(error);
      }
      spanSeriesRef.current = frame;
    }

    for (const line of lines) {
      const focused = focusRef.current;
      const hoverActive = hoverFocusedRef.current;
      const hidden = hiddenRef.current.has(line.slug);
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
          color: lineColor(line, focused, hoverActive, hidden),
          lineWidth: lineWidth(line, focused, hoverActive, hidden),
          priceLineVisible: false,
          lastValueVisible: false,
          crosshairMarkerVisible: !hidden && line.slug === focused,
          priceScaleId,
          priceFormat: PRICE_FORMAT,
          autoscaleInfoProvider,
        });
        setLine(drawn.solid, line.points);
      }
      if (line.held.length >= 2) {
        drawn.held = chart.addSeries(LineSeries, {
          color: heldColor(line, focused, hoverActive, hidden),
          lineWidth: lineWidth(line, focused, hoverActive, hidden),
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
    placeMarkerRef.current();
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
      const hidden = hiddenSlugs.has(line.slug);
      drawn.solid?.applyOptions({
        color: lineColor(line, focus, hoverFocused, hidden),
        lineWidth: lineWidth(line, focus, hoverFocused, hidden),
        crosshairMarkerVisible: !hidden && line.slug === focus,
      });
      drawn.held?.applyOptions({
        color: heldColor(line, focus, hoverFocused, hidden),
        lineWidth: lineWidth(line, focus, hoverFocused, hidden),
      });
    });
    placeTagsRef.current();
  }, [focus, hiddenSlugs, hoverFocused, lines]);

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
        hiddenSlugs,
        day,
        rect.left + x,
        rect.top + point.y,
        touchPinnedRef.current,
        rect
      )
    );
  }, [hiddenSlugs, lines]);

  const label = lines.map((line) => line.name).join(", ");
  const cursorClass = panning
    ? "cursor-grabbing"
    : spaceHeld
      ? "cursor-grab"
      : selection
        ? "cursor-col-resize"
        : hoveringLine
          ? "cursor-pointer"
          : "cursor-crosshair";

  return (
    <div ref={wrapperRef} className="relative h-full w-full overflow-hidden overscroll-none">
      <div
        ref={containerRef}
        className={`h-full w-full touch-pan-y select-none overscroll-none ${cursorClass}`}
        role="img"
        aria-label={label ? `Overlaid ${label}` : "Overlay"}
      />
      {eraBands.items.length > 0 && eraBands.plotHeight > 0 ? (
        <div
          aria-hidden
          data-era-bands=""
          style={{ height: eraBands.plotHeight }}
          className="pointer-events-none absolute inset-x-0 top-0 z-[2] overflow-hidden"
        >
          {eraBands.items.map((band) => (
            <div key={band.id} data-era-band={band.id}>
              <div
                style={{ left: band.left, width: band.width, height: eraBands.plotHeight }}
                className="absolute top-0 border-x border-dashed border-[#94a3b8]/18 bg-[#94a3b8]/[0.055]"
              />
              {band.label ? (
                <span
                  data-era-label={band.id}
                  style={{ left: band.labelLeft, top: Math.max(4, eraBands.plotHeight - 20) }}
                  className="absolute whitespace-nowrap rounded-sm border border-[var(--wr-border)]/90 bg-[var(--wr-bg)]/88 px-1 py-0.5 font-mono text-[9px] leading-none text-[var(--wr-muted)] backdrop-blur-[2px] sm:text-[9.5px]"
                >
                  {band.label}
                </span>
              ) : null}
            </div>
          ))}
        </div>
      ) : null}
      <div
        ref={markerLineRef}
        aria-hidden
        data-event-marker={BUFFETT_DEATH_DATE}
        data-visible="false"
        style={{ display: "none" }}
        className="pointer-events-none absolute left-0 top-0 z-[4] w-0 border-l border-dashed border-[#e2e8f0]/60 will-change-transform"
      />
      <div
        ref={markerLabelRef}
        aria-label={`${BUFFETT_DEATH_LABEL} (${stickerDate(BUFFETT_DEATH_DATE)})`}
        data-event-label={BUFFETT_DEATH_DATE}
        style={{ display: "none" }}
        className="pointer-events-none absolute left-0 top-1 z-[8] whitespace-nowrap rounded-sm border border-[var(--wr-border-bright)] bg-[var(--wr-bg)]/90 px-1.5 py-0.5 font-mono text-[10px] leading-none text-[var(--wr-fg)]/90 shadow-sm backdrop-blur-[2px] will-change-transform"
      >
        {BUFFETT_DEATH_LABEL}
      </div>
      {peakCallouts.length > 0 ? (
        <div
          aria-hidden
          data-peak-callouts=""
          className="pointer-events-none absolute inset-0 z-[7]"
        >
          {peakCallouts.map((peak) => {
            const dimmed =
              hoverFocused && peak.seriesSlug != null && focus !== peak.seriesSlug;
            const ringColor = peak.color ?? "#f1f5f9";
            return (
              <div
                key={peak.id}
                data-chart-peak={peak.id}
                data-peak-kind={peak.kind}
                className={`transition-opacity duration-150 ${
                  dimmed ? "opacity-35" : "opacity-100"
                }`}
              >
                <span
                  style={{
                    left: peak.dotX,
                    top: peak.dotY,
                    borderColor: ringColor,
                  }}
                  className="absolute size-[7px] -translate-x-1/2 -translate-y-1/2 rounded-full border-[1.5px] bg-[#070b10] shadow-[0_0_8px_rgba(241,245,249,0.45)]"
                />
                <span
                  style={{
                    left: peak.labelLeft,
                    top: peak.labelTop,
                    borderColor: peak.color ? withAlpha(peak.color, 0.5) : undefined,
                  }}
                  className="absolute whitespace-nowrap rounded-sm border border-[var(--wr-border-bright)] bg-[#070b10]/92 px-1.5 py-0.5 font-mono text-[9.5px] font-semibold leading-none tabular-nums text-[var(--wr-fg)] shadow-md backdrop-blur-[3px] sm:text-[10px]"
                >
                  {peak.text}
                </span>
              </div>
            );
          })}
        </div>
      ) : null}
      {selection ? (
        <>
          <div
            aria-hidden
            data-selection-band=""
            style={{
              left: selection.left,
              width: Math.max(2, selection.right - selection.left),
              height: selection.plotHeight,
            }}
            className="pointer-events-none absolute top-0 z-10 border-x border-[var(--wr-fg)]/45 bg-[var(--wr-fg)]/[0.11]"
          />
          {selection.delta || selection.prompt ? (
            <div
              aria-hidden
              data-selection-readout=""
              style={{ left: selection.readoutX }}
              className="pointer-events-none absolute top-2 z-20 -translate-x-1/2 whitespace-nowrap rounded border border-[var(--wr-border-bright)] bg-[var(--wr-panel)]/95 px-2 py-1 font-mono text-[11px] leading-none text-[var(--wr-fg)] shadow-lg backdrop-blur-sm"
            >
              {selection.prompt && selection.right - selection.left < 6 ? (
                <span className="text-[var(--wr-muted)]">{selection.prompt}</span>
              ) : selection.delta ? (
                <span className="inline-flex items-center gap-1.5">
                  {selection.delta.seriesColor ? (
                    <span
                      className="size-1.5 shrink-0 rounded-full"
                      style={{ background: selection.delta.seriesColor }}
                    />
                  ) : null}
                  {selection.delta.seriesName ? (
                    <span className="text-[var(--wr-muted)]">
                      {selection.delta.seriesName}
                    </span>
                  ) : null}
                  <span className="tabular-nums">{selection.delta.dateLabel}</span>
                  {selection.delta.changeLabel ? (
                    <span
                      className={`font-semibold tabular-nums ${
                        selection.delta.direction === "up"
                          ? "text-[#34d399]"
                          : selection.delta.direction === "down"
                            ? "text-[#fb4d5a]"
                            : "text-[var(--wr-muted)]"
                      }`}
                    >
                      {selection.delta.changeLabel}
                    </span>
                  ) : null}
                </span>
              ) : null}
            </div>
          ) : null}
        </>
      ) : null}
      {showHint && !selection ? (
        <>
          <div
            ref={hintRef}
            data-chart-hint=""
            className="pointer-events-auto absolute bottom-12 left-1/2 z-10 hidden -translate-x-1/2 items-center gap-2 whitespace-nowrap rounded border border-[var(--wr-border-bright)]/70 bg-[var(--wr-bg)]/85 px-2.5 py-1 font-mono text-[11px] text-[var(--wr-muted)] backdrop-blur-[3px] sm:inline-flex"
          >
            <span>Drag to zoom · Shift/Space + drag to pan · Click a line to hide</span>
            <button
              type="button"
              onClick={dismissHint}
              aria-label="Dismiss chart hint"
              className="px-0.5 text-[var(--wr-dim)] transition-colors hover:text-[var(--wr-fg)]"
            >
              ×
            </button>
          </div>
          <div
            ref={mobileHintRef}
            data-chart-mobile-hint=""
            className="pointer-events-auto absolute bottom-12 left-1/2 z-10 inline-flex max-w-[calc(100%-16px)] -translate-x-1/2 items-center gap-1.5 whitespace-nowrap rounded border border-[var(--wr-border-bright)]/70 bg-[var(--wr-bg)]/85 px-2 py-0.5 font-mono text-[10px] text-[var(--wr-muted)] backdrop-blur-[3px] sm:hidden short:hidden"
          >
            <span className="truncate">Pinch zoom · Drag pan · Hold select</span>
            <button
              type="button"
              onClick={dismissHint}
              aria-label="Dismiss chart hint"
              className="px-1 py-0.5 text-[var(--wr-dim)] transition-colors hover:text-[var(--wr-fg)]"
            >
              ×
            </button>
          </div>
        </>
      ) : null}
      <ul
        aria-hidden
        className="pointer-events-none absolute inset-y-0 right-1 z-[5] sm:right-2"
      >
        {tags.map((tag) => {
          const isFocused = !tag.hidden && tag.slug === focus;
          return (
            <li
              key={tag.slug}
              data-edge-tag={tag.slug}
              data-hidden={tag.hidden ? "true" : undefined}
              data-focused={isFocused ? "true" : undefined}
              style={
                tag.hidden
                  ? { top: tag.y, background: "#1b2432", color: "#64748b" }
                  : { top: tag.y, background: tag.color }
              }
              className={`absolute right-0 -translate-y-1/2 whitespace-nowrap rounded-sm px-1 font-mono text-[9px] font-semibold leading-[13px] tabular-nums transition-opacity duration-100 sm:text-[10px] sm:leading-[14px] ${
                tag.hidden
                  ? "z-0 opacity-65 ring-1 ring-inset ring-white/10"
                  : isFocused
                    ? "z-20 text-[#070b10] opacity-100"
                    : hoverFocused
                      ? "z-10 text-[#070b10] opacity-40"
                      : tag.slug === "buffett"
                        ? "z-10 text-[#070b10] opacity-90"
                        : "z-10 text-[#070b10] opacity-65"
              }`}
            >
              {tag.value}
            </li>
          );
        })}
      </ul>
      {tip && typeof document !== "undefined"
        ? createPortal(
            <div
              ref={tipRef}
              role="status"
              style={{ left: tip.left, top: tip.top, width: tip.width }}
              className={`fixed z-50 border border-[var(--wr-border-bright)] bg-[var(--wr-bg)]/95 px-2.5 py-2 font-mono text-[11px] leading-[15px] text-[var(--wr-fg)] backdrop-blur-sm ${
                tip.touch ? "pointer-events-auto" : "pointer-events-none"
              }`}
            >
              <div className="mb-1.5 flex items-center justify-between gap-2">
                <p className="text-[10px] tabular-nums text-[var(--wr-muted)]">
                  {tip.label}
                </p>
                {tip.touch ? (
                  <button
                    type="button"
                    onClick={() => hideTipRef.current(true)}
                    aria-label="Close readout"
                    className="-mr-1 -mt-1 inline-flex size-5 touch-manipulation items-center justify-center rounded-sm text-xs leading-none text-[var(--wr-dim)] hover:text-[var(--wr-fg)]"
                  >
                    ×
                  </button>
                ) : null}
              </div>
              <ul className={tip.twoCol ? "grid grid-cols-2 gap-x-3 gap-y-0.5" : "space-y-0.5"}>
                {tip.rows.map((row) => {
                  const isFocused = row.slug === focus;
                  return (
                    <li
                      key={row.slug}
                      data-tip-slug={row.slug}
                      data-focused={isFocused ? "true" : undefined}
                      className={`flex items-center justify-between gap-2 whitespace-nowrap ${
                        isFocused
                          ? "-mx-1 rounded-sm bg-white/[0.08] px-1 font-semibold text-[var(--wr-fg)]"
                          : ""
                      }`}
                    >
                      <span className="flex items-center gap-1.5">
                        <span
                          aria-hidden
                          className="size-1.5 shrink-0 rounded-full"
                          style={{ background: row.color }}
                        />
                        <span
                          className={
                            isFocused ? "text-[var(--wr-fg)]" : "text-[var(--wr-muted)]"
                          }
                        >
                          {row.name}
                        </span>
                      </span>
                      <span
                        className={`tabular-nums ${
                          row.held && !isFocused ? "text-[var(--wr-dim)]" : ""
                        }`}
                        title={row.held ? "Last print, held flat" : undefined}
                      >
                        {row.held ? `${row.value} ·held` : row.value}
                      </span>
                    </li>
                  );
                })}
              </ul>
            </div>,
            document.body
          )
        : null}
    </div>
  );
}

function resolveDateX(
  chart: IChartApi,
  day: string,
  width: number
): number | null {
  const direct = chart.timeScale().timeToCoordinate(day as Time);
  if (direct != null && Number.isFinite(direct)) return direct;
  const visible = chart.timeScale().getVisibleRange();
  const from = chartDay(visible?.from);
  const to = chartDay(visible?.to);
  if (!from || !to || day < from || day > to) return null;
  const fromMs = Date.parse(`${from}T00:00:00Z`);
  const toMs = Date.parse(`${to}T00:00:00Z`);
  const targetMs = Date.parse(`${day}T00:00:00Z`);
  if (!Number.isFinite(fromMs) || !Number.isFinite(toMs) || toMs <= fromMs) return null;
  return ((targetMs - fromMs) / (toMs - fromMs)) * width;
}

function sameEdgeTags(a: EdgeTag[], b: EdgeTag[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (
      a[i].slug !== b[i].slug ||
      a[i].value !== b[i].value ||
      a[i].hidden !== b[i].hidden ||
      a[i].color !== b[i].color ||
      Math.abs(a[i].y - b[i].y) >= 0.5
    ) {
      return false;
    }
  }
  return true;
}

function samePeakCallouts(a: PeakCalloutLayout[], b: PeakCalloutLayout[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (
      a[i].id !== b[i].id ||
      a[i].text !== b[i].text ||
      a[i].dotX !== b[i].dotX ||
      a[i].dotY !== b[i].dotY ||
      a[i].labelLeft !== b[i].labelLeft ||
      a[i].labelTop !== b[i].labelTop ||
      a[i].kind !== b[i].kind ||
      a[i].color !== b[i].color
    ) {
      return false;
    }
  }
  return true;
}

function sameEraBands(a: EraBandLayout[], b: EraBandLayout[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (
      a[i].id !== b[i].id ||
      a[i].left !== b[i].left ||
      a[i].width !== b[i].width ||
      a[i].label !== b[i].label ||
      a[i].labelLeft !== b[i].labelLeft
    ) {
      return false;
    }
  }
  return true;
}

let cachedTimelineKey = "";
let cachedTimelineData: Array<{ time: Time; value?: number }> = [];

/**
 * Uniform daily calendar timeline for the invisible frame series so mixed
 * annual (1929–1946), quarterly (1947+), and daily (1976+) series render on a
 * true linear calendar axis and every historical date resolves natively.
 */
function buildCalendarTimeline(
  from: string,
  to: string
): Array<{ time: Time; value?: number }> {
  const key = `${from}:${to}`;
  if (cachedTimelineKey === key) return cachedTimelineData;

  const startMs = Date.parse(`${from}T00:00:00Z`);
  const endMs = Date.parse(`${to}T00:00:00Z`);
  if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs < startMs) {
    return [{ time: from as Time, value: 50 }];
  }

  const out: Array<{ time: Time; value?: number }> = [];
  const cursor = new Date(startMs);
  while (cursor.getTime() <= endMs) {
    const y = cursor.getUTCFullYear();
    const m = String(cursor.getUTCMonth() + 1).padStart(2, "0");
    const d = String(cursor.getUTCDate()).padStart(2, "0");
    const day = `${y}-${m}-${d}`;
    if (day === from || day === to || day === BUFFETT_DEATH_DATE) {
      out.push({ time: day as Time, value: 50 });
    } else {
      out.push({ time: day as Time });
    }
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  cachedTimelineKey = key;
  cachedTimelineData = out;
  return out;
}

function computeEraBands(
  chart: IChartApi,
  width: number,
  plotHeight: number,
  visibleFrom: string | null,
  visibleTo: string | null
): EraBandLayout[] {
  if (width <= 0 || plotHeight < 80) return [];
  const compact = width < 640;
  const inputs: EraBandInput[] = [];

  for (const era of HISTORICAL_ERAS) {
    if (visibleFrom && era.to < visibleFrom) continue;
    if (visibleTo && era.from > visibleTo) continue;

    const clampedFrom = visibleFrom && era.from < visibleFrom ? visibleFrom : era.from;
    const clampedTo = visibleTo && era.to > visibleTo ? visibleTo : era.to;
    const leftX = resolveDateX(chart, clampedFrom, width);
    const rightX = resolveDateX(chart, clampedTo, width);
    if (leftX == null || rightX == null) continue;

    inputs.push({
      id: era.id,
      label: era.label,
      shortLabel: era.shortLabel,
      leftX,
      rightX,
      priority: era.priority,
    });
  }

  return resolveEraBands(inputs, width, compact);
}

function turningPointInputs(
  chart: IChartApi,
  line: OverlayEntry,
  seriesApi: ISeriesApi<"Line">,
  points: readonly TurningPoint[],
  width: number,
  compact: boolean,
  visibleFrom: string | null,
  visibleTo: string | null,
  priorityBoost = 0
): PeakCalloutInput[] {
  const out: PeakCalloutInput[] = [];
  for (const pt of points) {
    if (visibleFrom && pt.date < visibleFrom) continue;
    if (visibleTo && pt.date > visibleTo) continue;
    const x = resolveDateX(chart, pt.date, width);
    const drawValue = interpolatedValueOn(line.points, line.held, pt.date);
    const y = drawValue == null ? null : seriesApi.priceToCoordinate(drawValue);
    const text = compact
      ? `${pt.shortLabel} ${pt.formattedValue}`
      : `${pt.label} ${pt.formattedValue}`;
    const labelWidth = Math.round(text.length * (compact ? 6.0 : 6.4) + 14);
    out.push({
      id: pt.id,
      text,
      x,
      y,
      labelWidth,
      kind: pt.kind,
      color: line.slug === "buffett" ? undefined : line.color,
      priority: pt.priority + priorityBoost,
      seriesSlug: line.slug,
    });
  }
  return out;
}

function computePeakCallouts(
  chart: IChartApi,
  lines: OverlayEntry[],
  drawn: DrawnLine[],
  hidden: ReadonlySet<ReceiptSlug>,
  focus: ReceiptSlug | null,
  width: number,
  plotHeight: number,
  visibleFrom: string | null,
  visibleTo: string | null
): PeakCalloutLayout[] {
  if (width <= 0 || plotHeight < 80) return [];
  const compact = width < 640;

  const findLine = (slug: ReceiptSlug) => {
    if (hidden.has(slug)) return null;
    const index = lines.findIndex((line) => line.slug === slug);
    if (index < 0) return null;
    const api = drawn[index]?.solid ?? drawn[index]?.held;
    if (!api) return null;
    return { line: lines[index], api };
  };

  const buffett = findLine("buffett");
  const wagesGdp = findLine("wages-gdp");
  const wages = findLine("wages");

  const inputs: PeakCalloutInput[] = [];

  if (focus === "wages-gdp" && wagesGdp) {
    inputs.push(
      ...turningPointInputs(
        chart,
        wagesGdp.line,
        wagesGdp.api,
        computeWagesToGdpMarkers(wagesGdp.line.actual),
        width,
        compact,
        visibleFrom,
        visibleTo,
        0
      )
    );
  } else if (focus === "wages" && wages) {
    inputs.push(
      ...turningPointInputs(
        chart,
        wages.line,
        wages.api,
        computeUsWagesMarkers(wages.line.actual),
        width,
        compact,
        visibleFrom,
        visibleTo,
        0
      )
    );
  } else {
    if (buffett) {
      inputs.push(
        ...turningPointInputs(
          chart,
          buffett.line,
          buffett.api,
          computeBuffettTurningPoints(buffett.line.actual),
          width,
          compact,
          visibleFrom,
          visibleTo,
          0
        )
      );
    }
    if (wagesGdp) {
      // Showcase pre-1970 & major macro turning points on Wages/GDP alongside Buffett
      const macroMarkers = computeWagesToGdpMarkers(wagesGdp.line.actual).filter(
        (pt) =>
          pt.id === "wg-depression" ||
          pt.id === "wg-wwii" ||
          pt.id === "wg-1970" ||
          pt.id === "wg-record-low"
      );
      inputs.push(
        ...turningPointInputs(
          chart,
          wagesGdp.line,
          wagesGdp.api,
          macroMarkers,
          width,
          compact,
          visibleFrom,
          visibleTo,
          buffett ? 3 : 0
        )
      );
    }
  }

  return resolvePeakCallouts(inputs, width, plotHeight, compact);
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

function nearestLineAtPoint(
  chart: IChartApi,
  drawn: DrawnLine[],
  lines: OverlayEntry[],
  hidden: ReadonlySet<ReceiptSlug>,
  localX: number,
  localY: number,
  width: number,
  maxDistPx: number,
  includeHidden: boolean
): ReceiptSlug | null {
  const day = resolveDayAtX(chart, localX, width, lines);
  if (!day) return null;
  let bestSlug: ReceiptSlug | null = null;
  let bestScore = Number.POSITIVE_INFINITY;

  for (let i = lines.length - 1; i >= 0; i--) {
    const line = lines[i];
    const isHidden = hidden.has(line.slug);
    if (isHidden && !includeHidden) continue;
    const series = drawn[i];
    if (!series || series.slug !== line.slug) continue;
    const drawValue = interpolatedValueOn(line.points, line.held, day);
    if (drawValue == null) continue;
    const y = (series.solid ?? series.held)?.priceToCoordinate(drawValue);
    if (y == null || !Number.isFinite(y)) continue;
    const dist = Math.abs(y - localY);
    if (dist > maxDistPx) continue;
    const score = isHidden ? dist + 4 : dist;
    if (score < bestScore) {
      bestScore = score;
      bestSlug = line.slug;
    }
  }
  return bestSlug;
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
  hidden: ReadonlySet<ReceiptSlug>,
  day: string,
  anchorX: number,
  anchorY: number,
  touch: boolean,
  chartRect?: DOMRect
): Tip | null {
  const rows = hoverReadings(lines, day, hidden);
  if (rows.length === 0) return null;

  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const maxWidth = Math.max(168, vw - 16);
  const twoCol = touch && rows.length > 4 && vw >= 340;
  const width = Math.min(twoCol ? 324 : 204, maxWidth);
  const rowCount = twoCol ? Math.ceil(rows.length / 2) : rows.length;
  const height = 34 + rowCount * 17;

  let left: number;
  let top: number;

  if (touch && chartRect) {
    const minLeft = Math.max(8, chartRect.left + 8);
    const maxLeft = Math.max(minLeft, Math.min(vw - width - 8, chartRect.right - width - 8));
    const minTop = Math.max(8, chartRect.top + 8);
    const maxTop = Math.max(minTop, Math.min(vh - height - 8, chartRect.bottom - height - 34));

    const placeRight = anchorX - chartRect.left < chartRect.width * 0.5;
    left = placeRight ? maxLeft : minLeft;
    top = minTop;

    const fingerClear = 36;
    const overlapsFinger =
      anchorX >= left - 16 &&
      anchorX <= left + width + 16 &&
      anchorY >= top - 16 &&
      anchorY <= top + height + fingerClear;

    if (overlapsFinger) {
      const altLeft = placeRight ? minLeft : maxLeft;
      const altOverlaps =
        anchorX >= altLeft - 16 &&
        anchorX <= altLeft + width + 16 &&
        anchorY >= top - 16 &&
        anchorY <= top + height + fingerClear;
      if (!altOverlaps) {
        left = altLeft;
      } else {
        top = Math.min(maxTop, Math.max(minTop, anchorY + 44));
      }
    }
  } else {
    const maxLeft = Math.max(8, vw - width - 8);
    const maxTop = Math.max(8, vh - height - 8);
    left = anchorX + 14;
    top = anchorY - height - 16;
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
  hidden: ReadonlySet<ReceiptSlug>,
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
      hidden: hidden.has(line.slug),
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

function lineWidth(
  line: OverlayEntry,
  focus: ReceiptSlug | null,
  hoverFocused: boolean,
  hidden: boolean
): LineWidth {
  if (hidden) return 1;
  if (line.slug === focus) return 3;
  if (hoverFocused) return 1;
  if (line.slug === "buffett") return 2;
  return 1;
}

function lineColor(
  line: OverlayEntry,
  focus: ReceiptSlug | null,
  hoverFocused: boolean,
  hidden: boolean
): string {
  if (hidden) return withAlpha(line.color, 0.15);
  if (line.slug === focus) return withAlpha(line.color, 1);
  if (hoverFocused) {
    if (line.slug === "buffett") return withAlpha(line.color, 0.38);
    if (line.slug === "fear") return withAlpha(line.color, 0.18);
    return withAlpha(line.color, 0.28);
  }
  if (line.slug === "buffett") return withAlpha(line.color, 0.85);
  if (line.slug === "fear") return withAlpha(line.color, 0.35);
  return withAlpha(line.color, 0.55);
}

function heldColor(
  line: OverlayEntry,
  focus: ReceiptSlug | null,
  hoverFocused: boolean,
  hidden: boolean
): string {
  if (hidden) return withAlpha(line.color, 0.08);
  if (line.slug === focus) return withAlpha(line.color, 0.75);
  if (hoverFocused) {
    if (line.slug === "buffett") return withAlpha(line.color, 0.22);
    if (line.slug === "fear") return withAlpha(line.color, 0.1);
    return withAlpha(line.color, 0.16);
  }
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
  if (raw.length !== 6) return hex;
  const r = parseInt(raw.slice(0, 2), 16);
  const g = parseInt(raw.slice(2, 4), 16);
  const b = parseInt(raw.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}
