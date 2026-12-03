"use client";

import { useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

export function MetricInfo({
  label,
  note,
  hitSlop = "roomy",
}: {
  label: string;
  note: string;
  hitSlop?: "tight" | "roomy";
}) {
  const buttonRef = useRef<HTMLButtonElement>(null);
  const pointerTypeRef = useRef<string>("mouse");
  const [open, setOpen] = useState(false);
  const [pinned, setPinned] = useState(false);
  const [box, setBox] = useState<{
    top: number;
    left: number;
    width: number;
    lift: boolean;
  } | null>(null);
  const shown = open || pinned;

  useLayoutEffect(() => {
    if (!shown) return;
    const place = () => {
      const rect = buttonRef.current?.getBoundingClientRect();
      if (!rect) return;
      const width = Math.min(240, window.innerWidth - 16);
      const left = Math.min(
        Math.max(8, rect.left + rect.width / 2 - width / 2),
        window.innerWidth - width - 8
      );
      const estHeight = 92;
      const fitsBelow = rect.bottom + 8 + estHeight <= window.innerHeight - 8;
      const fitsAbove = rect.top - 8 - estHeight >= 8;
      const lift = !fitsBelow && fitsAbove;
      const top = lift
        ? Math.max(estHeight + 8, rect.top - 8)
        : Math.min(rect.bottom + 8, Math.max(8, window.innerHeight - estHeight - 8));
      setBox({ top, left, width, lift });
    };
    place();
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    return () => {
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
    };
  }, [shown]);

  useLayoutEffect(() => {
    if (!pinned) return;
    const onPointer = (event: PointerEvent) => {
      const target = event.target;
      if (!(target instanceof Node)) return;
      if (buttonRef.current?.contains(target)) return;
      setPinned(false);
      setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setPinned(false);
      setOpen(false);
    };
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [pinned]);

  const hitClass =
    hitSlop === "tight"
      ? "after:-inset-x-2 after:-inset-y-0.5"
      : "after:-inset-2";

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        aria-label={`About ${label}`}
        aria-expanded={shown}
        onPointerDown={(event) => {
          pointerTypeRef.current = event.pointerType;
        }}
        onPointerEnter={(event) => {
          if (event.pointerType !== "touch") setOpen(true);
        }}
        onPointerLeave={(event) => {
          if (event.pointerType !== "touch") setOpen(false);
        }}
        onFocus={() => {
          if (pointerTypeRef.current !== "touch") setOpen(true);
        }}
        onBlur={() => setOpen(false)}
        onClick={(event) => {
          event.stopPropagation();
          setPinned((value) => !value);
          setOpen(false);
        }}
        className={`relative inline-flex size-4 shrink-0 touch-manipulation items-center justify-center rounded-full border border-[var(--wr-dim)] font-mono text-[9px] leading-none text-[var(--wr-muted)] hover:border-[var(--wr-fg)] hover:text-[var(--wr-fg)] short:size-3.5 short:text-[8px] after:absolute after:content-[''] ${hitClass}`}
      >
        i
      </button>
      {shown && box
        ? createPortal(
            <div
              role="tooltip"
              style={{
                top: box.top,
                left: box.left,
                width: box.width,
                transform: box.lift ? "translateY(-100%)" : undefined,
              }}
              className="fixed z-[80] rounded-sm border border-[var(--wr-border-bright)] bg-[var(--wr-panel)] px-3 py-2 font-mono text-[11px] leading-snug text-[var(--wr-fg)] shadow-lg"
            >
              {note}
            </div>,
            document.body
          )
        : null}
    </>
  );
}
