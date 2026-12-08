"use client";

import { track } from "@vercel/analytics";
import {
  startTransition,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { ChevronDown, RotateCcw } from "lucide-react";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { FirstVisitExplainer } from "@/components/FirstVisitExplainer";
import { MetricInfo } from "@/components/MetricInfo";
import { OverlayChart, type RangeCommand } from "@/components/OverlayChart";
import { SayingLine } from "@/components/SayingLine";
import {
  ANALYTICS_EVENTS,
  receiptTapProps,
  shareTapProps,
  type ReceiptTapSource,
} from "@/lib/analytics-events";
import {
  getServerBoardCache,
  readBoardCache,
  subscribeBoardCache,
  writeBoardMetric,
} from "@/lib/board-cache";
import {
  markExplainerSeen,
  readExplainerServer,
  shouldShowFirstVisitExplainer,
  subscribeExplainer,
} from "@/lib/explainer";
import { METRIC_NOTES } from "@/lib/metric-notes";
import { SAYINGS } from "@/lib/sayings";
import {
  buildOverlay,
  formatCorrelation,
  formatWindowLabel,
  legendForWindow,
  matchPresetRange,
  presetSpan,
  type OverlaySpan,
} from "@/lib/overlay";
import {
  applyLiveSeries,
  EMPTY_SERIES,
  mergeSeries,
  normalizeSeries,
  type SeriesMap,
  type SeriesPoint,
} from "@/lib/series";
import type { MetricType } from "@/lib/supabase";
import {
  RANGE_WORDS,
  RECEIPTS,
  arrowFor,
  copySentence,
  parseHiddenSlugs,
  parseSlug,
  receiptBySlug,
  serializeHiddenSlugs,
  soloHiddenSlugs,
  stickerNumber,
  toggleHiddenSlug,
  verdictFromBuffett,
  type RangeWord,
  type ReceiptSlug,
} from "@/lib/verdict";

/** One hung public feed must not outlive this. The board does not wait on it. */
const FETCH_TIMEOUT_MS = 20_000;
const LEGEND_LONG_PRESS_MS = 420;

async function fetchSeries(
  type: MetricType,
  signal: AbortSignal
): Promise<SeriesPoint[]> {
  try {
    const res = await fetch(`/api/metrics/${type}?history=all`, { signal });
    if (!res.ok) return EMPTY_SERIES;
    const json = await res.json();
    return normalizeSeries(json?.data);
  } catch {
    return EMPTY_SERIES;
  }
}

export function Board({
  initialSeries,
  initialSlug,
  footer,
}: {
  initialSeries: SeriesMap;
  initialSlug: ReceiptSlug;
  footer?: React.ReactNode;
}) {
  const cached = useSyncExternalStore(
    subscribeBoardCache,
    readBoardCache,
    getServerBoardCache
  );
  const [live, setLive] = useState<SeriesMap>({});
  const [slug, setSlug] = useState<ReceiptSlug>(initialSlug);
  const [hiddenSlugs, setHiddenSlugs] = useState<ReadonlySet<ReceiptSlug>>(
    () => new Set()
  );
  const [hoveredSlug, setHoveredSlug] = useState<ReceiptSlug | null>(null);
  const [rangeCommand, setRangeCommand] = useState<RangeCommand>({
    range: "ALL",
    nonce: 0,
  });
  const [visibleWindow, setVisibleWindow] = useState<OverlaySpan | null>(null);
  const [saying, setSaying] = useState("");
  const [sharing, setSharing] = useState(false);
  const [copied, setCopied] = useState(false);
  const [inspecting, setInspecting] = useState(false);
  const [mobileLegendOpen, setMobileLegendOpen] = useState(false);
  const [explainerManualOpen, setExplainerManualOpen] = useState(false);
  const firstVisitOpen = useSyncExternalStore(
    subscribeExplainer,
    shouldShowFirstVisitExplainer,
    readExplainerServer
  );
  const explainerOpen = firstVisitOpen || explainerManualOpen;
  const closeExplainer = useCallback(() => {
    setExplainerManualOpen(false);
    markExplainerSeen();
  }, []);
  const legendBoxRef = useRef<HTMLDivElement>(null);
  const cardRef = useRef<{ url: string; blob: Promise<Blob | null> } | null>(null);
  const copyTimerRef = useRef<number | null>(null);
  const legendPressRef = useRef<{
    timer: number | null;
    soloed: boolean;
    startX: number;
    startY: number;
  }>({ timer: null, soloed: false, startX: 0, startY: 0 });

  const series = useMemo(() => {
    const seeded: SeriesMap = { ...initialSeries };
    for (const receipt of RECEIPTS) {
      const known = cached[receipt.metric];
      if (known && known.length >= 2) {
        seeded[receipt.metric] = mergeSeries(seeded[receipt.metric] ?? EMPTY_SERIES, known);
      }
    }
    return RECEIPTS.reduce(
      (next, receipt) => {
        const fresh = live[receipt.metric];
        if (!fresh || fresh.length < 2) return next;
        return {
          ...next,
          [receipt.metric]: mergeSeries(next[receipt.metric] ?? EMPTY_SERIES, fresh),
        };
      },
      seeded
    );
  }, [cached, initialSeries, live]);

  useEffect(() => {
    const sync = () => {
      const params = new URLSearchParams(window.location.search);
      setSlug(parseSlug(params.get("m")));
      setHiddenSlugs(new Set(parseHiddenSlugs(params.get("hide"))));
    };
    sync();
    window.addEventListener("popstate", sync);
    return () => window.removeEventListener("popstate", sync);
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);

    for (const receipt of RECEIPTS) {
      void fetchSeries(receipt.metric, controller.signal).then((points) => {
        if (controller.signal.aborted || points.length === 0) return;
        if (points.length >= 2) writeBoardMetric(receipt.metric, points);
        startTransition(() => {
          setLive((prev) => applyLiveSeries(prev, receipt.metric, points));
        });
      });
    }

    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, []);

  const active = receiptBySlug(slug);
  const buffettValue = series.buffett_indicator?.at(-1)?.value ?? null;
  const verdict = buffettValue == null ? null : verdictFromBuffett(buffettValue);
  const activePoints = series[active.metric] ?? EMPTY_SERIES;
  const activeValue = activePoints.at(-1)?.value ?? null;
  const activeNumber =
    activeValue == null ? "—" : stickerNumber(active.metric, activeValue);

  const overlay = useMemo(
    () => buildOverlay(series, "ALL", verdict?.color ?? "#d5dde8"),
    [series, verdict?.color]
  );

  const activePreset = useMemo(
    () => matchPresetRange(visibleWindow, overlay.span),
    [overlay.span, visibleWindow]
  );

  const legend = useMemo(
    () =>
      activePreset === "ALL"
        ? overlay.legend
        : legendForWindow(overlay.legend, series, visibleWindow),
    [activePreset, overlay.legend, series, visibleWindow]
  );

  const availableSlugs = useMemo(
    () => overlay.legend.map((entry) => entry.slug),
    [overlay.legend]
  );

  const colorBySlug = useMemo(() => {
    const map = new Map<ReceiptSlug, string>();
    for (const entry of overlay.legend) {
      map.set(entry.slug, entry.color);
    }
    return map;
  }, [overlay.legend]);

  const effectiveHovered =
    hoveredSlug && !hiddenSlugs.has(hoveredSlug) ? hoveredSlug : null;
  const focusedSlug: ReceiptSlug | null =
    effectiveHovered ?? (!hiddenSlugs.has(slug) ? slug : null);
  const hoverFocused = effectiveHovered !== null;

  const isZoomed = activePreset !== "ALL";
  const customWindowLabel =
    activePreset === null && visibleWindow
      ? formatWindowLabel(visibleWindow)
      : null;

  const syncHideUrl = useCallback((next: ReadonlySet<ReceiptSlug>) => {
    const url = new URL(window.location.href);
    const encoded = serializeHiddenSlugs(next);
    if (encoded) {
      url.searchParams.set("hide", encoded);
    } else {
      url.searchParams.delete("hide");
    }
    window.history.replaceState(null, "", `${url.pathname}${url.search}`);
  }, []);

  const toggleLine = useCallback(
    (target: ReceiptSlug) => {
      setHiddenSlugs((prev) => {
        const next = toggleHiddenSlug(prev, target);
        syncHideUrl(next);
        return next;
      });
      setHoveredSlug((current) => (current === target ? null : current));
    },
    [syncHideUrl]
  );

  const soloLine = useCallback(
    (target: ReceiptSlug) => {
      setHiddenSlugs((prev) => {
        const next = soloHiddenSlugs(prev, target, availableSlugs);
        syncHideUrl(next);
        return next;
      });
      setHoveredSlug((current) => (current && current !== target ? null : current));
    },
    [availableSlugs, syncHideUrl]
  );

  const showAllLines = useCallback(() => {
    const empty = new Set<ReceiptSlug>();
    setHiddenSlugs(empty);
    syncHideUrl(empty);
  }, [syncHideUrl]);

  const selectRange = (word: RangeWord) => {
    setRangeCommand((prev) => ({ range: word, nonce: prev.nonce + 1 }));
    setVisibleWindow(word === "ALL" ? null : presetSpan(word, overlay.span));
  };

  const sayingIndex =
    verdict && saying ? SAYINGS[verdict.word].indexOf(saying) : -1;
  const cardUrl = `/og?m=${slug}${sayingIndex >= 0 ? `&s=${sayingIndex}` : ""}`;

  // iOS drops the tap's share permission if the card is fetched after the tap.
  useEffect(() => {
    const timer = window.setTimeout(() => {
      if (cardRef.current?.url === cardUrl) return;
      const blob = fetch(cardUrl)
        .then((res) => (res.ok ? res.blob() : null))
        .catch(() => null);
      cardRef.current = { url: cardUrl, blob };
    }, 1500);
    return () => window.clearTimeout(timer);
  }, [cardUrl]);

  const promote = (next: ReceiptSlug, source: ReceiptTapSource) => {
    track(ANALYTICS_EVENTS.RECEIPT_TAP, receiptTapProps(next, source));
    setSlug(next);
    const url = new URL(window.location.href);
    url.searchParams.set("m", next);
    window.history.pushState(null, "", `${url.pathname}${url.search}`);
  };

  const onCopy = async () => {
    const sentence = copySentence(
      active.name,
      activeNumber,
      verdict?.copyWord ?? null
    );
    const line = `${sentence} ${window.location.href}`;
    try {
      await navigator.clipboard.writeText(line);
      setCopied(true);
      if (copyTimerRef.current) window.clearTimeout(copyTimerRef.current);
      copyTimerRef.current = window.setTimeout(() => setCopied(false), 1500);
    } catch {
      /* clipboard unavailable */
    }
  };

  useEffect(() => {
    const press = legendPressRef.current;
    return () => {
      if (copyTimerRef.current) window.clearTimeout(copyTimerRef.current);
      if (press.timer != null) window.clearTimeout(press.timer);
    };
  }, []);

  useEffect(() => {
    if (!mobileLegendOpen) return;
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target;
      if (!(target instanceof Node)) return;
      if (legendBoxRef.current?.contains(target)) return;
      setMobileLegendOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMobileLegendOpen(false);
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [mobileLegendOpen]);

  const onShare = async () => {
    if (sharing) return;
    track(
      ANALYTICS_EVENTS.SHARE_TAP,
      shareTapProps({
        metric: slug,
        verdict: verdict?.word ?? null,
        saying,
        sayingIndex,
      })
    );
    setSharing(true);
    try {
      const text = copySentence(active.name, activeNumber, verdict?.copyWord ?? null);
      const cached = cardRef.current?.url === cardUrl ? cardRef.current.blob : null;
      const blob =
        (await cached) ??
        (await fetch(cardUrl)
          .then((res) => (res.ok ? res.blob() : null))
          .catch(() => null));
      const touch = window.matchMedia("(pointer: coarse)").matches;
      if (blob) {
        const name = `buffetr-${slug}.png`;
        const file = new File([blob], name, { type: "image/png" });
        if (touch && navigator.canShare?.({ files: [file] })) {
          try {
            await navigator.share({
              files: [file],
              text,
              url: window.location.href,
            });
          } catch {
            /* share sheet dismissed */
          }
          return;
        }
        if (touch && typeof navigator.share === "function") {
          try {
            await navigator.share({
              text,
              url: window.location.href,
            });
          } catch {
            /* share sheet dismissed */
          }
          return;
        }
        const href = URL.createObjectURL(blob);
        const link = document.createElement("a");
        link.href = href;
        link.download = name;
        link.click();
        window.setTimeout(() => URL.revokeObjectURL(href), 1000);
      } else if (touch && typeof navigator.share === "function") {
        try {
          await navigator.share({ text, url: window.location.href });
        } catch {
          /* share sheet dismissed */
        }
      }
    } finally {
      setSharing(false);
    }
  };

  const clearLegendTimer = () => {
    if (legendPressRef.current.timer != null) {
      window.clearTimeout(legendPressRef.current.timer);
      legendPressRef.current.timer = null;
    }
  };

  return (
    <main className="board-lock board-safe flex h-screen w-full flex-col overflow-hidden bg-[var(--wr-bg)] text-[var(--wr-fg)] supports-[height:100dvh]:h-dvh">
      <section className="flex min-h-0 flex-1 flex-col">
        <div className="flex items-end justify-between gap-3 px-3.5 pt-3 sm:gap-4 sm:px-6 sm:pt-5 short:px-4 short:pt-1.5">
          <h1
            className="min-w-0 text-[clamp(2.75rem,13vw,3.75rem)] font-bold leading-none tracking-tight sm:text-7xl lg:text-8xl short:text-4xl"
            style={{ color: verdict?.color ?? "#d5dde8" }}
          >
            <span className="sr-only">Buffett Indicator today: </span>
            {verdict?.word ?? "—"}
          </h1>
          <p className="shrink-0 font-mono text-[clamp(1.625rem,7.5vw,2.25rem)] font-medium leading-none tabular-nums tracking-tight sm:text-5xl short:text-2xl">
            {activeNumber}
          </p>
        </div>

        <SayingLine band={verdict?.word ?? null} ready onLine={setSaying} />

        <div className="relative min-h-0 flex-1">
          {overlay.draw.length >= 1 ? (
            <ErrorBoundary
              fallback={
                <p className="flex h-full items-center justify-center font-mono text-4xl text-[var(--wr-dim)]">
                  —
                </p>
              }
            >
              <div className="absolute inset-0">
                <OverlayChart
                  lines={overlay.draw}
                  focus={focusedSlug}
                  hoverFocused={hoverFocused}
                  hiddenSlugs={hiddenSlugs}
                  span={overlay.span}
                  rangeCommand={rangeCommand}
                  onVisibleRangeChange={setVisibleWindow}
                  onTouchInspect={setInspecting}
                  onHoverFocusChange={setHoveredSlug}
                  onToggleLine={toggleLine}
                  onSoloLine={soloLine}
                />
              </div>
              <div
                ref={legendBoxRef}
                aria-hidden={inspecting || undefined}
                className={`pointer-events-none absolute left-2 top-1.5 z-10 flex max-h-[calc(100%-26px)] flex-col items-start gap-1 transition-opacity duration-100 sm:left-5 sm:top-2 short:left-3 short:top-1 ${
                  inspecting ? "opacity-0" : "opacity-100"
                }`}
              >
                <div
                  className={`flex items-center gap-1.5 sm:hidden ${
                    inspecting ? "pointer-events-none" : "pointer-events-auto"
                  }`}
                >
                  <button
                    type="button"
                    data-mobile-legend-toggle=""
                    aria-expanded={mobileLegendOpen}
                    onClick={() => setMobileLegendOpen((open) => !open)}
                    className="inline-flex min-h-[30px] touch-manipulation items-center gap-1.5 rounded border border-[var(--wr-border-bright)]/80 bg-[var(--wr-bg)]/85 px-2 py-1 font-mono text-[11px] leading-none text-[var(--wr-muted)] backdrop-blur-[3px] active:bg-white/[0.08]"
                  >
                    <span aria-hidden className="inline-flex items-center gap-0.5">
                      {legend.slice(0, 3).map((entry) => (
                        <span
                          key={entry.slug}
                          className="size-1.5 rounded-full"
                          style={{
                            background: hiddenSlugs.has(entry.slug)
                              ? "#475569"
                              : entry.color,
                          }}
                        />
                      ))}
                    </span>
                    <span className="tabular-nums text-[var(--wr-fg)]">
                      {hiddenSlugs.size > 0
                        ? `Lines ${legend.length - hiddenSlugs.size}/${legend.length}`
                        : "Lines"}
                    </span>
                    <ChevronDown
                      aria-hidden
                      className={`size-3 shrink-0 transition-transform duration-150 ${
                        mobileLegendOpen ? "rotate-180" : ""
                      }`}
                    />
                  </button>
                  {hiddenSlugs.size > 0 && !mobileLegendOpen ? (
                    <button
                      type="button"
                      data-show-all-mobile=""
                      onClick={showAllLines}
                      className="inline-flex min-h-[30px] touch-manipulation items-center rounded border border-[var(--wr-border-bright)] bg-[var(--wr-panel)]/90 px-2 py-1 font-mono text-[11px] leading-none text-[var(--wr-muted)] active:bg-white/[0.08]"
                    >
                      Show all
                    </button>
                  ) : null}
                  {customWindowLabel && !mobileLegendOpen ? (
                    <span
                      data-mobile-visible-window=""
                      className="pointer-events-none max-w-[150px] truncate rounded bg-[var(--wr-bg)]/80 px-1.5 py-1 font-mono text-[10px] leading-none tabular-nums text-[var(--wr-muted)] backdrop-blur-[2px]"
                    >
                      {customWindowLabel}
                    </span>
                  ) : null}
                </div>
                <ol
                  className={`${
                    mobileLegendOpen ? "flex" : "hidden"
                  } max-h-[calc(100%-34px)] flex-col gap-0.5 overflow-y-auto rounded border border-[var(--wr-border-bright)]/60 bg-[var(--wr-bg)]/92 px-2 py-1.5 font-mono text-[12px] leading-tight shadow-lg backdrop-blur-sm sm:flex sm:max-h-full sm:border-0 sm:bg-[var(--wr-bg)]/55 sm:px-1.5 sm:py-1 sm:text-xs sm:shadow-none sm:backdrop-blur-[2px] short:gap-0 short:py-0.5 short:text-[10px] short:leading-[13px]`}
                >
                {legend.map((entry) => {
                  const isHidden = hiddenSlugs.has(entry.slug);
                  const isFocused = !isHidden && focusedSlug === entry.slug;
                  return (
                    <li
                      key={entry.slug}
                      className={`flex min-h-[34px] items-center justify-between gap-2 sm:min-h-0 sm:justify-start sm:gap-1.5 short:min-h-0 ${
                        inspecting ? "pointer-events-none" : "pointer-events-auto"
                      }`}
                    >
                      <button
                        type="button"
                        aria-pressed={!isHidden}
                        data-legend-slug={entry.slug}
                        data-hidden={isHidden ? "true" : undefined}
                        data-focused={isFocused ? "true" : undefined}
                        title={
                          isHidden
                            ? "Click to show · Alt-click to solo"
                            : "Click to hide · Alt-click to solo"
                        }
                        onMouseEnter={() => {
                          if (!isHidden) setHoveredSlug(entry.slug);
                        }}
                        onMouseLeave={() => {
                          setHoveredSlug((cur) => (cur === entry.slug ? null : cur));
                        }}
                        onTouchStart={(event) => {
                          clearLegendTimer();
                          const touch = event.touches[0];
                          legendPressRef.current.soloed = false;
                          legendPressRef.current.startX = touch?.clientX ?? 0;
                          legendPressRef.current.startY = touch?.clientY ?? 0;
                          legendPressRef.current.timer = window.setTimeout(() => {
                            legendPressRef.current.timer = null;
                            legendPressRef.current.soloed = true;
                            try {
                              navigator.vibrate?.(12);
                            } catch {
                              /* ignore */
                            }
                            soloLine(entry.slug);
                          }, LEGEND_LONG_PRESS_MS);
                        }}
                        onTouchMove={(event) => {
                          const touch = event.touches[0];
                          if (!touch) return;
                          if (
                            Math.hypot(
                              touch.clientX - legendPressRef.current.startX,
                              touch.clientY - legendPressRef.current.startY
                            ) > 10
                          ) {
                            clearLegendTimer();
                          }
                        }}
                        onTouchEnd={() => {
                          clearLegendTimer();
                        }}
                        onTouchCancel={() => {
                          clearLegendTimer();
                          legendPressRef.current.soloed = false;
                        }}
                        onClick={(event) => {
                          if (legendPressRef.current.soloed) {
                            legendPressRef.current.soloed = false;
                            return;
                          }
                          if (event.altKey) {
                            soloLine(entry.slug);
                          } else {
                            toggleLine(entry.slug);
                          }
                        }}
                        className={`flex min-h-[34px] flex-1 touch-manipulation items-center gap-1.5 py-1 transition-opacity duration-100 sm:min-h-0 sm:flex-none sm:py-0 short:min-h-0 short:py-0 ${
                          isHidden
                            ? "text-[var(--wr-dim)] opacity-45 line-through hover:opacity-75"
                            : isFocused
                              ? "font-semibold text-[var(--wr-fg)]"
                              : hoverFocused
                                ? "text-[var(--wr-muted)] opacity-55 hover:text-[var(--wr-fg)] hover:opacity-100"
                                : "text-[var(--wr-muted)] hover:text-[var(--wr-fg)]"
                        }`}
                      >
                        <span
                          aria-hidden
                          className={`size-1.5 shrink-0 rounded-full transition-transform duration-100 ${
                            isFocused ? "scale-125" : ""
                          }`}
                          style={{
                            background: isHidden ? "#475569" : entry.color,
                          }}
                        />
                        <span>{entry.name}</span>
                        <span className="tabular-nums text-[var(--wr-dim)]">
                          {formatCorrelation(entry.correlation)}
                        </span>
                      </button>
                      <MetricInfo
                        label={entry.name}
                        note={METRIC_NOTES[entry.slug]}
                        hitSlop="tight"
                      />
                    </li>
                  );
                })}
                {hiddenSlugs.size > 0 ? (
                  <li
                    className={`mt-0.5 border-t border-[var(--wr-border)]/70 pt-1 ${
                      inspecting ? "pointer-events-none" : "pointer-events-auto"
                    }`}
                  >
                    <button
                      type="button"
                      data-show-all=""
                      onClick={showAllLines}
                      className="inline-flex min-h-[32px] touch-manipulation items-center rounded-sm border border-[var(--wr-border-bright)] bg-[var(--wr-panel)]/90 px-2 py-1 font-mono text-[11px] leading-tight text-[var(--wr-muted)] transition-colors hover:border-[var(--wr-muted)] hover:text-[var(--wr-fg)] sm:min-h-0 sm:px-1.5 sm:py-0.5 sm:text-[10px]"
                    >
                      Show all
                    </button>
                  </li>
                ) : null}
                </ol>
              </div>
            </ErrorBoundary>
          ) : (
            <div className="flex h-full items-center justify-center font-mono text-4xl text-[var(--wr-dim)]">
              —
            </div>
          )}
        </div>

        <div className="flex items-center justify-between gap-2 px-3.5 py-0.5 sm:px-6 sm:py-2 short:px-4 short:py-0.5">
          <div className="flex min-w-0 items-center gap-1 font-mono text-sm sm:gap-3 short:text-xs">
            {RANGE_WORDS.map((word) => (
              <button
                key={word}
                type="button"
                aria-pressed={activePreset === word}
                onClick={() => selectRange(word)}
                className={`inline-flex min-h-[40px] min-w-[36px] touch-manipulation items-center justify-center px-2 py-1.5 first:-ml-2 sm:min-h-0 sm:min-w-0 sm:px-1.5 sm:first:-ml-1.5 short:min-h-0 short:min-w-0 short:py-1 ${
                  activePreset === word
                    ? "font-semibold text-[var(--wr-fg)] sm:font-normal"
                    : "text-[var(--wr-dim)] hover:text-[var(--wr-muted)]"
                }`}
              >
                {word}
              </button>
            ))}
            {isZoomed ? (
              <button
                type="button"
                onClick={() => selectRange("ALL")}
                data-chart-reset=""
                title="Fit all history (or double-click chart)"
                className="inline-flex min-h-[34px] shrink-0 touch-manipulation items-center gap-1 rounded-sm border border-[var(--wr-border-bright)] bg-[var(--wr-panel)]/90 px-2.5 py-1 font-mono text-xs leading-tight text-[var(--wr-muted)] transition-colors hover:border-[var(--wr-muted)] hover:text-[var(--wr-fg)] active:bg-white/[0.08] sm:min-h-0 sm:px-1.5 sm:py-0.5 sm:text-[11px] short:min-h-0 short:text-[10px]"
              >
                <RotateCcw className="size-3 shrink-0" aria-hidden />
                <span>Reset</span>
              </button>
            ) : null}
            {customWindowLabel ? (
              <span
                data-visible-window=""
                className="hidden truncate font-mono text-[11px] tabular-nums text-[var(--wr-dim)] sm:inline"
              >
                {customWindowLabel}
              </span>
            ) : null}
          </div>
          <div className="flex shrink-0 items-center gap-1 font-mono text-sm sm:gap-3.5 short:text-xs">
            <button
              type="button"
              data-explainer-trigger=""
              aria-label="Help"
              aria-haspopup="dialog"
              aria-expanded={explainerOpen}
              title="Help"
              onClick={() => setExplainerManualOpen(true)}
              className="inline-flex min-h-[40px] min-w-[34px] touch-manipulation items-center justify-center px-1 py-1.5 text-[var(--wr-muted)] transition-colors hover:text-[var(--wr-fg)] active:text-[var(--wr-fg)] sm:min-h-0 sm:min-w-0 sm:px-0.5 short:min-h-0 short:py-1"
            >
              <span
                aria-hidden
                className="inline-flex size-5 items-center justify-center rounded-full border border-[var(--wr-dim)] text-[11px] leading-none transition-colors hover:border-[var(--wr-fg)] sm:size-[18px] sm:text-[10px]"
              >
                ?
              </span>
            </button>
            <button
              type="button"
              onClick={onCopy}
              className="inline-flex min-h-[40px] touch-manipulation items-center px-2 py-1.5 text-[var(--wr-muted)] hover:text-[var(--wr-fg)] active:text-[var(--wr-fg)] sm:min-h-0 sm:px-1.5 short:min-h-0 short:py-1"
            >
              {copied ? "Copied" : "Copy"}
            </button>
            <button
              type="button"
              onClick={onShare}
              aria-busy={sharing}
              className="inline-flex min-h-[40px] touch-manipulation items-center -mr-2 px-2 py-1.5 font-semibold hover:brightness-125 active:brightness-125 sm:min-h-0 sm:-mr-1.5 sm:px-1.5 short:min-h-0 short:py-1"
              style={{ color: verdict?.color ?? "#d5dde8" }}
            >
              {sharing ? "Sharing…" : "Share"}
            </button>
          </div>
        </div>
      </section>

      <section className="grid shrink-0 grid-cols-4 gap-px border-t border-[var(--wr-border)] bg-[var(--wr-border)] sm:grid-cols-5 lg:grid-cols-10 short:grid-cols-10">
        {RECEIPTS.map((receipt, index) => {
          const points = series[receipt.metric] ?? EMPTY_SERIES;
          const value = points.at(-1)?.value ?? null;
          const number = value == null ? "—" : stickerNumber(receipt.metric, value);
          const arrow =
            value == null || points.length < 2
              ? null
              : arrowFor([points[points.length - 2].value, value]);
          const selected = slug === receipt.slug;
          const isHidden = hiddenSlugs.has(receipt.slug);
          const isFocused = !isHidden && focusedSlug === receipt.slug;
          const accent = colorBySlug.get(receipt.slug);
          const mobileSpan = index >= 8 ? "col-span-2 sm:col-span-1 short:col-span-1" : "";
          return (
            <div
              key={receipt.slug}
              data-receipt-slug={receipt.slug}
              data-focused={isFocused ? "true" : undefined}
              data-hidden={isHidden ? "true" : undefined}
              style={
                isFocused && accent
                  ? { boxShadow: `inset 0 2px 0 0 ${accent}` }
                  : undefined
              }
              onMouseEnter={() => {
                if (!isHidden) setHoveredSlug(receipt.slug);
              }}
              onMouseLeave={() => {
                setHoveredSlug((cur) => (cur === receipt.slug ? null : cur));
              }}
              className={`relative flex min-h-[48px] min-w-0 flex-col items-start justify-center px-2 py-1.5 text-left font-mono tabular-nums transition-colors duration-100 sm:min-h-0 sm:px-3 sm:py-2.5 lg:px-2.5 xl:px-3.5 short:min-h-0 short:px-1.5 short:py-1 ${mobileSpan} ${
                isFocused
                  ? "bg-white/[0.14] text-[var(--wr-fg)]"
                  : selected
                    ? "bg-white/[0.06] text-[var(--wr-muted)]"
                    : isHidden
                      ? "bg-[var(--wr-bg)] text-[var(--wr-dim)]/55"
                      : "bg-[var(--wr-bg)] text-[var(--wr-dim)]"
              }`}
            >
              <button
                type="button"
                aria-pressed={selected}
                onClick={() => promote(receipt.slug, "receipt")}
                className={`flex h-full w-full touch-manipulation flex-col items-start justify-center gap-0.5 text-left active:opacity-80 ${
                  isFocused
                    ? "font-semibold"
                    : selected
                      ? ""
                      : "hover:text-[var(--wr-muted)]"
                }`}
              >
                <span className="flex w-full items-center gap-1 pr-4 text-[9.5px] uppercase tracking-[0.06em] sm:gap-1.5 sm:pr-5 sm:text-[10px] sm:tracking-[0.12em] lg:tracking-[0.08em] xl:tracking-[0.12em] short:pr-4 short:text-[8.5px] short:tracking-[0.04em]">
                  {accent ? (
                    <span
                      aria-hidden
                      className="size-1.5 shrink-0 rounded-full"
                      style={{ background: isHidden ? "#475569" : accent }}
                    />
                  ) : null}
                  <span className="min-w-0 truncate">{receipt.name}</span>
                </span>
                <span className="whitespace-nowrap text-[13px] leading-tight sm:text-sm xl:text-base short:text-[11px]">
                  {number}
                  {arrow ? <span aria-hidden> {arrow}</span> : null}
                </span>
              </button>
              <span className="absolute right-1 top-1.5 flex leading-none sm:right-2 sm:top-2 lg:right-1.5 xl:right-2 short:right-1 short:top-1">
                <MetricInfo label={receipt.name} note={METRIC_NOTES[receipt.slug]} />
              </span>
            </div>
          );
        })}
      </section>

      {footer}

      <FirstVisitExplainer
        open={explainerOpen}
        accentColor={verdict?.color ?? "#d5dde8"}
        buffettValue={buffettValue}
        buffettSeries={series.buffett_indicator}
        verdictWord={verdict?.word ?? null}
        onClose={closeExplainer}
      />
    </main>
  );
}
