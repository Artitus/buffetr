"use client";

import { track } from "@vercel/analytics";
import {
  startTransition,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { RotateCcw } from "lucide-react";
import { ErrorBoundary } from "@/components/ErrorBoundary";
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
  parseSlug,
  receiptBySlug,
  stickerNumber,
  verdictFromBuffett,
  type RangeWord,
  type ReceiptSlug,
} from "@/lib/verdict";

/** One hung public feed must not outlive this. The board does not wait on it. */
const FETCH_TIMEOUT_MS = 20_000;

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
  const [rangeCommand, setRangeCommand] = useState<RangeCommand>({
    range: "ALL",
    nonce: 0,
  });
  const [visibleWindow, setVisibleWindow] = useState<OverlaySpan | null>(null);
  const [saying, setSaying] = useState("");
  const [sharing, setSharing] = useState(false);
  const [copied, setCopied] = useState(false);
  const [inspecting, setInspecting] = useState(false);
  const cardRef = useRef<{ url: string; blob: Promise<Blob | null> } | null>(null);
  const copyTimerRef = useRef<number | null>(null);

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
      setSlug(parseSlug(new URLSearchParams(window.location.search).get("m")));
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

  const isZoomed = activePreset !== "ALL";
  const customWindowLabel =
    activePreset === null && visibleWindow
      ? formatWindowLabel(visibleWindow)
      : null;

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
    return () => {
      if (copyTimerRef.current) window.clearTimeout(copyTimerRef.current);
    };
  }, []);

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
                  focus={slug}
                  span={overlay.span}
                  rangeCommand={rangeCommand}
                  onVisibleRangeChange={setVisibleWindow}
                  onTouchInspect={setInspecting}
                />
              </div>
              <ol
                aria-hidden={inspecting || undefined}
                className={`pointer-events-none absolute left-2 top-1.5 z-10 flex max-h-[calc(100%-26px)] flex-col gap-0.5 overflow-y-auto rounded bg-[var(--wr-bg)]/75 px-1.5 py-1 font-mono text-[11px] leading-tight backdrop-blur-[2px] transition-opacity duration-100 sm:left-5 sm:top-2 sm:bg-[var(--wr-bg)]/55 sm:text-xs short:left-3 short:top-1 short:gap-0 short:py-0.5 short:text-[10px] short:leading-[13px] ${
                  inspecting ? "opacity-0" : "opacity-100"
                }`}
              >
                {legend.map((entry) => {
                  const selected = slug === entry.slug;
                  return (
                    <li
                      key={entry.slug}
                      className={`flex items-center gap-1.5 ${
                        inspecting ? "pointer-events-none" : "pointer-events-auto"
                      }`}
                    >
                      <button
                        type="button"
                        aria-pressed={selected}
                        onClick={() => promote(entry.slug, "legend")}
                        className={`flex touch-manipulation items-center gap-1.5 ${
                          selected
                            ? "text-[var(--wr-fg)]"
                            : "text-[var(--wr-muted)] hover:text-[var(--wr-fg)]"
                        }`}
                      >
                        <span
                          aria-hidden
                          className="size-1.5 shrink-0 rounded-full"
                          style={{ background: entry.color }}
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
              </ol>
            </ErrorBoundary>
          ) : (
            <div className="flex h-full items-center justify-center font-mono text-4xl text-[var(--wr-dim)]">
              —
            </div>
          )}
        </div>

        <div className="flex items-center justify-between gap-2 px-3.5 py-1 sm:px-6 sm:py-2 short:px-4 short:py-0.5">
          <div className="flex min-w-0 items-center gap-1.5 font-mono text-sm sm:gap-3 short:text-xs">
            {RANGE_WORDS.map((word) => (
              <button
                key={word}
                type="button"
                aria-pressed={activePreset === word}
                onClick={() => selectRange(word)}
                className={`touch-manipulation px-1.5 py-1.5 first:-ml-1.5 short:py-1 ${
                  activePreset === word
                    ? "text-[var(--wr-fg)]"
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
                className="inline-flex shrink-0 touch-manipulation items-center gap-1 rounded-sm border border-[var(--wr-border-bright)] bg-[var(--wr-panel)]/90 px-1.5 py-0.5 font-mono text-[11px] leading-tight text-[var(--wr-muted)] transition-colors hover:border-[var(--wr-muted)] hover:text-[var(--wr-fg)] short:text-[10px]"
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
          <div className="flex shrink-0 gap-2 font-mono text-sm sm:gap-4 short:text-xs">
            <button
              type="button"
              onClick={onCopy}
              className="touch-manipulation px-1.5 py-1.5 text-[var(--wr-muted)] hover:text-[var(--wr-fg)] short:py-1"
            >
              {copied ? "Copied" : "Copy"}
            </button>
            <button
              type="button"
              onClick={onShare}
              aria-busy={sharing}
              className="touch-manipulation -mr-1.5 px-1.5 py-1.5 font-semibold hover:brightness-125 short:py-1"
              style={{ color: verdict?.color ?? "#d5dde8" }}
            >
              {sharing ? "Cooking…" : "Share"}
            </button>
          </div>
        </div>
      </section>

      <section className="grid shrink-0 grid-cols-4 gap-px border-t border-[var(--wr-border)] bg-[var(--wr-border)] lg:grid-cols-8 short:grid-cols-8">
        {RECEIPTS.map((receipt) => {
          const points = series[receipt.metric] ?? EMPTY_SERIES;
          const value = points.at(-1)?.value ?? null;
          const number = value == null ? "—" : stickerNumber(receipt.metric, value);
          const arrow = value == null ? null : arrowFor(points.map((point) => point.value));
          const selected = slug === receipt.slug;
          return (
            <div
              key={receipt.slug}
              className={`relative flex min-w-0 flex-col items-start px-2 py-2 text-left font-mono tabular-nums sm:px-3.5 sm:py-2.5 short:px-1.5 short:py-1 ${
                selected
                  ? "bg-white/10 text-[var(--wr-fg)]"
                  : "bg-[var(--wr-bg)] text-[var(--wr-dim)]"
              }`}
            >
              <button
                type="button"
                aria-pressed={selected}
                onClick={() => promote(receipt.slug, "receipt")}
                className={`flex w-full touch-manipulation flex-col items-start gap-0.5 text-left ${
                  selected ? "" : "hover:text-[var(--wr-muted)]"
                }`}
              >
                <span className="block w-full truncate pr-4 text-[9px] uppercase tracking-[0.06em] sm:pr-5 sm:text-[10px] sm:tracking-[0.14em] short:pr-4 short:text-[8.5px] short:tracking-[0.04em]">
                  {receipt.name}
                </span>
                <span className="whitespace-nowrap text-[12px] leading-tight sm:text-base short:text-[11px]">
                  {number}
                  {arrow ? <span aria-hidden> {arrow}</span> : null}
                </span>
              </button>
              <span className="absolute right-1 top-1.5 flex leading-none sm:right-2 sm:top-2 short:right-1 short:top-1">
                <MetricInfo label={receipt.name} note={METRIC_NOTES[receipt.slug]} />
              </span>
            </div>
          );
        })}
      </section>

      {footer}
    </main>
  );
}
