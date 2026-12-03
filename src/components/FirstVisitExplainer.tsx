"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ChevronDown, X } from "lucide-react";
import { PeakComparison } from "@/components/PeakComparison";
import { computeBuffettPeaks } from "@/lib/buffett-peaks";
import { formatExplainerThesis } from "@/lib/explainer";
import type { SeriesPoint } from "@/lib/series";
import type { VerdictWord } from "@/lib/verdict";

const BANDS: ReadonlyArray<{ range: string; word: VerdictWord; color: string }> = [
  { range: "<75", word: "CHEAP", color: "#34d399" },
  { range: "75–100", word: "FINE", color: "#d5dde8" },
  { range: "100–140", word: "HOT", color: "#fbbf24" },
  { range: "140+", word: "COOKED", color: "#fb4d5a" },
];

const DESKTOP_GESTURES: ReadonlyArray<[string, string]> = [
  ["Drag", "zoom range"],
  ["Shift / Space + drag", "pan"],
  ["Wheel", "zoom"],
  ["Double-click", "reset"],
  ["Click line", "hide"],
  ["Alt-click", "solo"],
];

const MOBILE_GESTURES: ReadonlyArray<[string, string]> = [
  ["Pinch", "zoom"],
  ["Drag", "pan"],
  ["Hold + drag", "select"],
  ["Double-tap", "reset"],
  ["Lines", "hide / solo"],
];

export function FirstVisitExplainer({
  open,
  accentColor,
  buffettValue,
  buffettSeries,
  verdictWord,
  onClose,
}: {
  open: boolean;
  accentColor: string;
  buffettValue?: number | null;
  buffettSeries?: readonly SeriesPoint[];
  verdictWord?: VerdictWord | null;
  onClose: () => void;
}) {
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const [thesisOpen, setThesisOpen] = useState(true);
  const peaks = useMemo(
    () => computeBuffettPeaks(buffettSeries, buffettValue),
    [buffettSeries, buffettValue]
  );
  const thesis = useMemo(
    () => formatExplainerThesis(buffettValue, peaks),
    [buffettValue, peaks]
  );

  useEffect(() => {
    if (!open) return;
    closeButtonRef.current?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  if (!open || typeof document === "undefined") return null;

  return createPortal(
    <div
      data-first-visit-explainer=""
      role="dialog"
      aria-modal="true"
      aria-labelledby="explainer-title"
      className="fixed inset-0 z-[90] flex items-end justify-center bg-[#04070b]/80 p-2.5 backdrop-blur-[3px] sm:items-center sm:p-5"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        data-explainer-card=""
        className="max-h-[calc(100dvh-1.25rem)] w-full max-w-[540px] overflow-y-auto rounded border border-[var(--wr-border-bright)] bg-[var(--wr-panel)] p-3 text-[var(--wr-fg)] shadow-[0_24px_70px_rgba(0,0,0,0.7)] sm:p-5"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <h2
                id="explainer-title"
                className="text-base font-bold leading-none tracking-tight sm:text-xl"
              >
                Buffett Indicator
              </h2>
              {thesis.readingPct ? (
                <span
                  className="inline-flex items-center gap-1 rounded-sm border px-1.5 py-0.5 font-mono text-[11px] font-semibold leading-none tabular-nums"
                  style={{
                    color: accentColor,
                    borderColor: `${accentColor}4d`,
                    backgroundColor: `${accentColor}16`,
                  }}
                >
                  {thesis.readingPct}
                  {verdictWord ? ` ${verdictWord}` : ""}
                </span>
              ) : null}
            </div>
            <p className="mt-1 font-mono text-[11px] leading-snug text-[var(--wr-muted)]">
              {thesis.definitionLine}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            data-explainer-close=""
            className="inline-flex size-7 shrink-0 touch-manipulation items-center justify-center rounded-sm border border-[var(--wr-border)] text-[var(--wr-muted)] transition-colors hover:border-[var(--wr-border-bright)] hover:text-[var(--wr-fg)] sm:size-8"
          >
            <X className="size-4" aria-hidden />
          </button>
        </div>

        <div className="mt-2.5 space-y-2 font-mono text-[11px] leading-snug text-[var(--wr-muted)] sm:mt-3 sm:space-y-2.5 sm:text-xs sm:leading-relaxed">
          <PeakComparison
            peaks={peaks}
            accentColor={accentColor}
            verdictWord={verdictWord}
            variant="modal"
          />

          <dl className="grid grid-cols-4 gap-1.5 text-center text-[10px] leading-tight">
            {BANDS.map((band) => {
              const active = verdictWord === band.word;
              return (
                <div
                  key={band.word}
                  style={
                    active
                      ? {
                          borderColor: `${band.color}66`,
                          backgroundColor: `${band.color}12`,
                        }
                      : undefined
                  }
                  className={`rounded-sm border px-1 py-1 ${
                    active
                      ? ""
                      : "border-[var(--wr-border)] bg-[var(--wr-bg)]/60"
                  }`}
                >
                  <dt className="tabular-nums text-[var(--wr-dim)]">
                    {band.range}
                  </dt>
                  <dd
                    className="mt-0.5 font-semibold tracking-wide"
                    style={{ color: band.color }}
                  >
                    {band.word}
                  </dd>
                </div>
              );
            })}
          </dl>

          <div
            data-explainer-thesis=""
            className="rounded-sm border border-[var(--wr-border)] bg-[var(--wr-bg)]/60 px-3 py-2"
          >
            <button
              type="button"
              aria-expanded={thesisOpen}
              onClick={() => setThesisOpen((isOpen) => !isOpen)}
              className="flex w-full touch-manipulation items-center justify-between gap-2 text-left text-[10px] uppercase tracking-[0.14em] text-[var(--wr-fg)]"
            >
              <span>Why it&apos;s bad</span>
              <ChevronDown
                aria-hidden
                className={`size-3.5 shrink-0 text-[var(--wr-dim)] transition-transform duration-150 ${
                  thesisOpen ? "rotate-180" : ""
                }`}
              />
            </button>
            {thesisOpen ? (
              <div className="mt-1.5 space-y-1 text-[10.5px] leading-snug text-[var(--wr-muted)] sm:space-y-1.5 sm:text-[11.5px] sm:leading-relaxed">
                <p>
                  Profits are a slice of GDP. Prices can outrun output for
                  years, not forever; high starting valuations mean weak
                  10-year returns.
                </p>
                <p>
                  {thesis.peakLine} The gap closes two ways: a crash, or a
                  decade sideways while GDP catches up.
                </p>
                <p>
                  The overlay scales debt, homes, gold, and BTC together:
                  everything inflated on cheap money, not growth. Nowhere cheap
                  to hide.
                </p>
              </div>
            ) : null}
          </div>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <div className="hidden rounded-sm border border-[var(--wr-border)] bg-[var(--wr-bg)]/60 px-3 py-2 sm:block">
              <p className="text-[10px] uppercase tracking-[0.14em] text-[var(--wr-dim)]">
                Desktop
              </p>
              <ul className="mt-1 space-y-0.5 text-[11px] leading-snug">
                {DESKTOP_GESTURES.map(([key, action]) => (
                  <li
                    key={key}
                    className="flex items-baseline justify-between gap-2"
                  >
                    <span className="shrink-0 font-semibold text-[var(--wr-fg)]">
                      {key}
                    </span>
                    <span className="text-right text-[var(--wr-muted)]">
                      {action}
                    </span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="rounded-sm border border-[var(--wr-border)] bg-[var(--wr-bg)]/60 px-3 py-1.5 sm:py-2">
              <p className="text-[10px] uppercase tracking-[0.14em] text-[var(--wr-dim)]">
                <span className="sm:hidden">Controls</span>
                <span className="hidden sm:inline">Mobile</span>
              </p>
              <ul className="mt-1 grid grid-cols-2 gap-x-3 gap-y-0.5 text-[10.5px] leading-snug sm:block sm:space-y-0.5 sm:text-[11px]">
                {MOBILE_GESTURES.map(([key, action]) => (
                  <li
                    key={key}
                    className="flex items-baseline justify-between gap-1.5"
                  >
                    <span className="shrink-0 font-semibold text-[var(--wr-fg)]">
                      {key}
                    </span>
                    <span className="truncate text-right text-[var(--wr-muted)]">
                      {action}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>

        <div className="mt-2.5 flex items-center justify-between gap-3 border-t border-[var(--wr-border)] pt-2.5 sm:mt-3.5 sm:pt-3">
          <p className="font-mono text-[10px] text-[var(--wr-dim)]">
            Reopen via{" "}
            <span className="inline-flex size-4 items-center justify-center rounded-full border border-[var(--wr-dim)] text-[9px] text-[var(--wr-muted)]">
              ?
            </span>
          </p>
          <button
            ref={closeButtonRef}
            type="button"
            data-explainer-dismiss=""
            onClick={onClose}
            className="min-h-[34px] shrink-0 touch-manipulation rounded-sm px-3.5 py-1.5 font-mono text-xs font-semibold text-[#070b10] transition-opacity hover:opacity-90 active:opacity-80 sm:min-h-[36px]"
            style={{ background: accentColor }}
          >
            Close
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}
