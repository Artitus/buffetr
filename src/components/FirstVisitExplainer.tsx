"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ChevronDown, X } from "lucide-react";
import { formatExplainerThesis } from "@/lib/explainer";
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
  ["1-finger drag", "pan"],
  ["Long-press + drag", "select range"],
  ["Double-tap", "reset"],
  ["Lines", "legend, hide, solo"],
];

export function FirstVisitExplainer({
  open,
  accentColor,
  buffettValue,
  verdictWord,
  onClose,
}: {
  open: boolean;
  accentColor: string;
  buffettValue?: number | null;
  verdictWord?: VerdictWord | null;
  onClose: () => void;
}) {
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const [thesisOpen, setThesisOpen] = useState(true);
  const thesis = formatExplainerThesis(buffettValue);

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
      className="fixed inset-0 z-[90] flex items-end justify-center bg-[#04070b]/75 p-2.5 backdrop-blur-[2px] sm:items-center sm:p-6"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="max-h-[calc(100dvh-1.25rem)] w-full max-w-lg overflow-y-auto rounded border border-[var(--wr-border-bright)] bg-[var(--wr-panel)] p-3.5 text-[var(--wr-fg)] shadow-2xl sm:p-5">
        <div className="flex items-center justify-between gap-3">
          <div className="flex min-w-0 flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
            <h2
              id="explainer-title"
              className="text-base font-bold tracking-tight sm:text-xl"
            >
              Buffett Indicator
            </h2>
            {thesis.readingPct ? (
              <span
                className="font-mono text-xs font-semibold tabular-nums"
                style={{ color: accentColor }}
              >
                {thesis.readingPct}
                {verdictWord ? ` ${verdictWord}` : ""}
              </span>
            ) : null}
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

        <div className="mt-2.5 space-y-2.5 font-mono text-[11px] leading-snug text-[var(--wr-muted)] sm:mt-3 sm:space-y-3 sm:text-xs sm:leading-relaxed">
          <div className="rounded-sm border border-[var(--wr-border)] bg-[var(--wr-bg)]/80 px-3 py-2">
            <p className="text-[var(--wr-fg)]">{thesis.definitionLine}</p>
            <dl className="mt-2 grid grid-cols-4 gap-1.5 text-center text-[10px] leading-tight">
              {BANDS.map((band) => {
                const active = verdictWord === band.word;
                return (
                  <div
                    key={band.word}
                    className={`rounded-sm border px-1 py-1 ${
                      active
                        ? "border-[var(--wr-border-bright)] bg-[var(--wr-panel)]"
                        : "border-[var(--wr-border)] bg-[var(--wr-panel)]/60"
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
          </div>

          <div
            data-explainer-thesis=""
            className="rounded-sm border border-[var(--wr-border)] bg-[var(--wr-bg)]/60 px-3 py-2"
          >
            <button
              type="button"
              aria-expanded={thesisOpen}
              onClick={() => setThesisOpen((open) => !open)}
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
              <div className="mt-1.5 space-y-1.5 text-[11px] leading-snug text-[var(--wr-muted)] sm:text-[11.5px] sm:leading-relaxed">
                <p>
                  Profits are a slice of GDP; prices can outrun the economy for
                  a while, not forever. High starting valuations historically
                  mean weak 10-year returns.
                </p>
                <p>
                  {thesis.peakLine} The gap closes two ways: a crash, or a
                  decade sideways while GDP catches up.
                </p>
                <p>
                  The overlay lines (debt, home prices, gold, BTC) are scaled
                  together: everything inflated on cheap money and debt, not
                  growth. Nowhere cheap to hide.
                </p>
              </div>
            ) : null}
          </div>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <div className="hidden rounded-sm border border-[var(--wr-border)] bg-[var(--wr-bg)]/60 px-3 py-2 sm:block">
              <p className="text-[10px] uppercase tracking-[0.14em] text-[var(--wr-dim)]">
                Desktop
              </p>
              <ul className="mt-1.5 space-y-1 text-[11px] leading-snug">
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

            <div className="rounded-sm border border-[var(--wr-border)] bg-[var(--wr-bg)]/60 px-3 py-2">
              <p className="text-[10px] uppercase tracking-[0.14em] text-[var(--wr-dim)]">
                Mobile
              </p>
              <ul className="mt-1.5 space-y-1 text-[11px] leading-snug">
                {MOBILE_GESTURES.map(([key, action]) => (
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
          </div>
        </div>

        <div className="mt-3 flex items-center justify-between gap-3 border-t border-[var(--wr-border)] pt-2.5 sm:mt-4 sm:pt-3">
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
