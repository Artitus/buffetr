"use client";

import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";

const BANDS: ReadonlyArray<{ range: string; word: string; color: string }> = [
  { range: "<75", word: "CHEAP", color: "#34d399" },
  { range: "75–100", word: "FINE", color: "#d5dde8" },
  { range: "100–140", word: "HOT", color: "#fbbf24" },
  { range: "140+", word: "COOKED", color: "#fb4d5a" },
];

const DESKTOP_GESTURES: ReadonlyArray<[string, string]> = [
  ["Drag", "zoom a range"],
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
  ["Lines pill", "legend, hide & solo"],
];

export function FirstVisitExplainer({
  open,
  accentColor,
  onClose,
}: {
  open: boolean;
  accentColor: string;
  onClose: () => void;
}) {
  const closeButtonRef = useRef<HTMLButtonElement>(null);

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
      className="fixed inset-0 z-[90] flex items-end justify-center bg-[#04070b]/75 p-3 backdrop-blur-[2px] sm:items-center sm:p-6"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="max-h-[calc(100dvh-1.5rem)] w-full max-w-lg overflow-y-auto rounded border border-[var(--wr-border-bright)] bg-[var(--wr-panel)] p-4 text-[var(--wr-fg)] shadow-2xl sm:p-5">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-[var(--wr-dim)]">
              Buffetr · Quick Read
            </p>
            <h2
              id="explainer-title"
              className="mt-0.5 text-lg font-bold tracking-tight sm:text-xl"
            >
              One ratio, seven receipts.
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close guide"
            data-explainer-close=""
            className="inline-flex size-8 shrink-0 touch-manipulation items-center justify-center rounded-sm border border-[var(--wr-border)] text-[var(--wr-muted)] transition-colors hover:border-[var(--wr-border-bright)] hover:text-[var(--wr-fg)]"
          >
            <X className="size-4" aria-hidden />
          </button>
        </div>

        <div className="mt-3 space-y-3 font-mono text-[11.5px] leading-relaxed text-[var(--wr-muted)] sm:text-xs">
          <div className="rounded-sm border border-[var(--wr-border)] bg-[var(--wr-bg)]/80 px-3 py-2.5">
            <p className="text-[var(--wr-fg)]">
              The big number is the{" "}
              <span className="font-semibold">Buffett Indicator</span>: US stock
              market cap divided by GDP. The word is its band.
            </p>
            <dl className="mt-2 grid grid-cols-4 gap-1.5 text-center text-[10px] leading-tight">
              {BANDS.map((band) => (
                <div
                  key={band.word}
                  className="rounded-sm border border-[var(--wr-border)] bg-[var(--wr-panel)]/70 px-1 py-1.5"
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
              ))}
            </dl>
          </div>

          <p>
            The other seven lines—BTC, houses, debt, gold, fear, 10Y-2Y, and
            mortgage—are scaled overlays on the same timeline so you can compare
            cycles side by side. Tap any box below to put its print up top.
          </p>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <div className="order-2 rounded-sm border border-[var(--wr-border)] bg-[var(--wr-bg)]/60 px-3 py-2 sm:order-1">
              <p className="text-[10px] uppercase tracking-[0.14em] text-[var(--wr-dim)]">
                Desktop
              </p>
              <ul className="mt-1.5 space-y-1 text-[11px] leading-snug">
                {DESKTOP_GESTURES.map(([key, action]) => (
                  <li key={key} className="flex items-baseline justify-between gap-2">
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

            <div className="order-1 rounded-sm border border-[var(--wr-border)] bg-[var(--wr-bg)]/60 px-3 py-2 sm:order-2">
              <p className="text-[10px] uppercase tracking-[0.14em] text-[var(--wr-dim)]">
                Mobile
              </p>
              <ul className="mt-1.5 space-y-1 text-[11px] leading-snug">
                {MOBILE_GESTURES.map(([key, action]) => (
                  <li key={key} className="flex items-baseline justify-between gap-2">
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

        <div className="mt-4 flex items-center justify-between gap-3 border-t border-[var(--wr-border)] pt-3">
          <p className="font-mono text-[10px] text-[var(--wr-dim)]">
            Not advice. Reopen anytime via{" "}
            <span className="inline-flex size-4 items-center justify-center rounded-full border border-[var(--wr-dim)] text-[9px] text-[var(--wr-muted)]">
              ?
            </span>
          </p>
          <button
            ref={closeButtonRef}
            type="button"
            data-explainer-dismiss=""
            onClick={onClose}
            className="min-h-[36px] shrink-0 touch-manipulation rounded-sm px-3.5 py-1.5 font-mono text-xs font-semibold text-[#070b10] transition-opacity hover:opacity-90 active:opacity-80"
            style={{ background: accentColor }}
          >
            Got it
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}
