"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ChevronDown, X } from "lucide-react";
import { PeakComparison } from "@/components/PeakComparison";
import { computeBuffettPeaks } from "@/lib/buffett-peaks";
import { formatExplainerThesis } from "@/lib/explainer";
import type { SeriesPoint } from "@/lib/series";
import type { VerdictWord } from "@/lib/verdict";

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
  ["Hold + drag", "select range"],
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
  const [controlsOpen, setControlsOpen] = useState(false);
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
      className="fixed inset-0 z-[90] flex items-end justify-center bg-[#04070b]/82 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur-[3px] sm:items-center sm:p-6"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        data-explainer-card=""
        className="flex max-h-[calc(100dvh-1.5rem)] w-full max-w-[500px] flex-col overflow-hidden rounded-md border border-[var(--wr-border-bright)] bg-[var(--wr-panel)] text-[var(--wr-fg)] shadow-[0_24px_70px_rgba(0,0,0,0.75)]"
      >
        <div className="min-h-0 flex-1 overflow-y-auto">
          {/* Section 1: Live reading + verdict */}
          <section className="border-b border-[var(--wr-border)] px-4 pb-3.5 pt-3.5 sm:px-6 sm:pb-4 sm:pt-5">
            <div className="flex items-center justify-between gap-3">
              <h2
                id="explainer-title"
                className="font-mono text-[11px] font-medium uppercase tracking-[0.14em] text-[var(--wr-muted)]"
              >
                Buffett Indicator
              </h2>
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

            {thesis.readingPct ? (
              <div className="mt-1.5 flex items-baseline gap-2.5">
                <span
                  className="font-mono text-3xl font-bold leading-none tabular-nums tracking-tight sm:text-4xl"
                  style={{ color: accentColor }}
                >
                  {thesis.readingPct}
                </span>
                {verdictWord ? (
                  <span
                    className="inline-flex items-center rounded-sm border px-2 py-0.5 font-mono text-xs font-bold leading-none tracking-[0.08em]"
                    style={{
                      color: accentColor,
                      borderColor: `${accentColor}4d`,
                      backgroundColor: `${accentColor}16`,
                    }}
                  >
                    {verdictWord}
                  </span>
                ) : null}
              </div>
            ) : null}

            <p className="mt-2 font-sans text-[13px] leading-snug text-[var(--wr-muted)] sm:text-sm">
              {thesis.definitionLine}
            </p>
          </section>

          {/* Section 2: Historical peak comparison + bold headline takeaway */}
          <section className="border-b border-[var(--wr-border)] px-4 py-3.5 sm:px-6 sm:py-4">
            <PeakComparison
              peaks={peaks}
              accentColor={accentColor}
              verdictWord={verdictWord}
              variant="modal"
            />
            <p
              data-explainer-headline=""
              className="mt-3 font-sans text-[14px] font-semibold leading-snug text-[var(--wr-fg)] sm:text-[15px]"
            >
              {thesis.peakLine}
            </p>
          </section>

          {/* Section 3: Why it's bad */}
          <section
            data-explainer-thesis=""
            className="px-4 py-3.5 sm:px-6 sm:py-4"
          >
            <p className="font-mono text-[10px] font-medium uppercase tracking-[0.14em] text-[var(--wr-dim)]">
              Why it&apos;s bad
            </p>
            <ul className="mt-2 space-y-2 font-sans text-[13px] leading-snug text-[var(--wr-muted)] sm:text-[13.5px] sm:leading-relaxed">
              <li className="flex items-start gap-2.5">
                <span
                  aria-hidden
                  className="mt-[7px] size-1.5 shrink-0 rounded-full bg-[var(--wr-dim)]"
                />
                <span>
                  Prices can outrun GDP for years, not forever. The gap closes by
                  a crash or a decade sideways.
                </span>
              </li>
              <li className="flex items-start gap-2.5">
                <span
                  aria-hidden
                  className="mt-[7px] size-1.5 shrink-0 rounded-full bg-[var(--wr-dim)]"
                />
                <span>
                  The overlay tracks debt, homes, gold, and BTC: everything
                  inflated on cheap money. Nowhere cheap to hide.
                </span>
              </li>
            </ul>
          </section>
        </div>

        {/* Section 4: Collapsed Controls + footer */}
        <section className="shrink-0 border-t border-[var(--wr-border)] px-4 py-3 sm:px-6 sm:py-3.5">
          {controlsOpen ? (
            <div
              data-explainer-controls-panel=""
              className="mb-3 rounded-sm border border-[var(--wr-border)] bg-[var(--wr-bg)]/70 px-3 py-2 font-mono text-[11px]"
            >
              <ul className="hidden grid-cols-2 gap-x-4 gap-y-1 sm:grid">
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
              <ul className="space-y-1 sm:hidden">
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
          ) : null}

          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <button
                type="button"
                data-explainer-controls-toggle=""
                aria-expanded={controlsOpen}
                onClick={() => setControlsOpen((v) => !v)}
                className="inline-flex min-h-[34px] touch-manipulation items-center gap-1 rounded-sm border border-[var(--wr-border)] px-2.5 py-1 font-mono text-[11px] text-[var(--wr-muted)] transition-colors hover:border-[var(--wr-border-bright)] hover:text-[var(--wr-fg)]"
              >
                <span>Controls</span>
                <ChevronDown
                  aria-hidden
                  className={`size-3.5 shrink-0 text-[var(--wr-dim)] transition-transform duration-150 ${
                    controlsOpen ? "rotate-180" : ""
                  }`}
                />
              </button>
              <span className="font-mono text-[10px] text-[var(--wr-dim)]">
                Reopen via{" "}
                <span className="inline-flex size-4 items-center justify-center rounded-full border border-[var(--wr-dim)] text-[9px] text-[var(--wr-muted)]">
                  ?
                </span>
              </span>
            </div>

            <button
              ref={closeButtonRef}
              type="button"
              data-explainer-dismiss=""
              onClick={onClose}
              className="min-h-[36px] shrink-0 touch-manipulation rounded-sm px-4 py-1.5 font-mono text-xs font-semibold text-[#070b10] transition-opacity hover:opacity-90 active:opacity-80"
              style={{ background: accentColor }}
            >
              Close
            </button>
          </div>
        </section>
      </div>
    </div>,
    document.body
  );
}
