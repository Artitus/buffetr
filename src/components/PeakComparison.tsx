import type { BuffettPeaks } from "@/lib/buffett-peaks";
import type { VerdictWord } from "@/lib/verdict";

interface PeakBar {
  id: "dotcom" | "peak2021" | "today";
  label: string;
  sublabel: string;
  value: number;
  rounded: number;
  isToday: boolean;
  tone: "muted" | "mid" | "accent";
}

function withAlpha(hex: string, alpha: number): string {
  const raw = hex.replace("#", "");
  if (raw.length !== 6) return hex;
  const r = parseInt(raw.slice(0, 2), 16);
  const g = parseInt(raw.slice(2, 4), 16);
  const b = parseInt(raw.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

export function PeakComparison({
  peaks,
  accentColor,
  verdictWord,
  variant = "modal",
}: {
  peaks: BuffettPeaks;
  accentColor: string;
  verdictWord?: VerdictWord | null;
  variant?: "modal" | "page";
}) {
  const bars: PeakBar[] = [];
  if (peaks.dotCom) {
    bars.push({
      id: "dotcom",
      label: peaks.dotCom.label,
      sublabel: peaks.dotCom.monthLabel,
      value: peaks.dotCom.value,
      rounded: peaks.dotCom.rounded,
      isToday: false,
      tone: "muted",
    });
  }
  if (peaks.peak2021) {
    bars.push({
      id: "peak2021",
      label: peaks.peak2021.label,
      sublabel: peaks.peak2021.monthLabel,
      value: peaks.peak2021.value,
      rounded: peaks.peak2021.rounded,
      isToday: false,
      tone: "mid",
    });
  }
  if (peaks.today) {
    bars.push({
      id: "today",
      label: "Today",
      sublabel: verdictWord ?? peaks.today.monthLabel,
      value: peaks.today.value,
      rounded: peaks.today.rounded,
      isToday: true,
      tone: "accent",
    });
  }

  if (bars.length < 2) return null;

  const isModal = variant === "modal";
  const cookedPct = Math.min(94, Math.max(10, (peaks.cookedThreshold / peaks.scaleMax) * 100));
  const glowBg = `radial-gradient(56% 85% at 72% 46%, ${withAlpha(accentColor, 0.16)}, transparent 72%)`;
  const gridCols = bars.length === 3 ? "grid-cols-3" : "grid-cols-2";

  return (
    <div
      data-peak-comparison={variant}
      style={{ backgroundImage: glowBg }}
      className={`relative overflow-hidden rounded border border-[var(--wr-border-bright)]/80 bg-[#080d14] font-mono ${
        isModal ? "px-3 py-2.5 sm:px-4 sm:py-3" : "px-4 py-4 sm:px-5 sm:py-5"
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-1.5">
        <span className="text-[9.5px] font-medium uppercase tracking-[0.09em] text-[var(--wr-muted)] sm:text-[10px] sm:tracking-[0.14em]">
          Historical peaks
        </span>
        {peaks.summaryBadge ? (
          <span
            data-peak-delta=""
            style={{
              color: accentColor,
              backgroundColor: withAlpha(accentColor, 0.12),
              borderColor: withAlpha(accentColor, 0.34),
            }}
            className="inline-flex items-center rounded-sm border px-1.5 py-0.5 text-[9.5px] font-semibold leading-none tabular-nums sm:text-[10px]"
          >
            {peaks.summaryBadge}
          </span>
        ) : null}
      </div>

      <div className={isModal ? "mt-1 pt-4 sm:mt-1.5 sm:pt-5" : "mt-2 pt-5 sm:pt-6"}>
        <div
          className={`relative border-b border-[var(--wr-border-bright)]/70 pr-12 sm:pr-14 ${
            isModal ? "h-[82px] sm:h-[104px]" : "h-[152px] sm:h-[180px]"
          }`}
        >
          {/* 140% COOKED benchmark hairline + right-gutter label */}
          <div
            aria-hidden
            style={{ bottom: `${cookedPct}%` }}
            className="pointer-events-none absolute inset-x-0 z-0 flex items-center"
          >
            <div className="mr-12 flex-1 border-t border-dashed border-[#fb4d5a]/45 sm:mr-14" />
            <div className="absolute right-0 -translate-y-1/2 text-right leading-[1.15]">
              <div className="text-[9px] font-semibold tabular-nums text-[#fb4d5a]/90">
                140%
              </div>
              <div className="text-[8px] tracking-[0.08em] text-[#fb4d5a]/65">
                COOKED
              </div>
            </div>
          </div>

          <div
            className={`relative z-10 grid h-full ${gridCols} ${
              isModal ? "gap-3 px-1 sm:gap-6 sm:px-2" : "gap-4 px-2 sm:gap-10 sm:px-4"
            }`}
          >
            {bars.map((bar) => {
              const heightPct = Math.min(100, Math.max(4, (bar.value / peaks.scaleMax) * 100));
              const barStyle =
                bar.tone === "accent"
                  ? {
                      height: `${heightPct}%`,
                      background: `linear-gradient(180deg, ${accentColor} 0%, ${withAlpha(accentColor, 0.28)} 100%)`,
                      borderTop: `2px solid ${accentColor}`,
                      boxShadow: `0 -2px 18px ${withAlpha(accentColor, 0.45)}, 0 0 24px ${withAlpha(accentColor, 0.18)}`,
                    }
                  : bar.tone === "mid"
                    ? {
                        height: `${heightPct}%`,
                        background:
                          "linear-gradient(180deg, rgba(139, 162, 188, 0.65) 0%, rgba(56, 76, 98, 0.22) 100%)",
                        borderTop: "1.5px solid rgba(186, 206, 228, 0.72)",
                      }
                    : {
                        height: `${heightPct}%`,
                        background:
                          "linear-gradient(180deg, rgba(96, 118, 144, 0.52) 0%, rgba(40, 56, 74, 0.18) 100%)",
                        borderTop: "1.5px solid rgba(144, 168, 194, 0.58)",
                      };

              return (
                <div
                  key={bar.id}
                  data-peak-bar={bar.id}
                  data-peak-value={bar.rounded}
                  className="relative flex h-full flex-col items-center justify-end"
                >
                  <span
                    style={{
                      bottom: `calc(${heightPct}% + 5px)`,
                      color: bar.isToday ? accentColor : undefined,
                    }}
                    className={`absolute left-1/2 -translate-x-1/2 whitespace-nowrap tabular-nums leading-none ${
                      bar.isToday
                        ? isModal
                          ? "text-sm font-bold sm:text-base"
                          : "text-base font-bold sm:text-xl"
                        : isModal
                          ? "text-xs font-semibold text-[#c6d3e3] sm:text-sm"
                          : "text-sm font-semibold text-[#c6d3e3] sm:text-base"
                    }`}
                  >
                    {bar.rounded}%
                  </span>

                  <div
                    style={barStyle}
                    className={`w-full rounded-t-[3px] transition-[height] duration-300 ${
                      isModal ? "max-w-[52px] sm:max-w-[70px]" : "max-w-[72px] sm:max-w-[96px]"
                    } ${
                      bar.isToday
                        ? "ring-1 ring-inset ring-white/15"
                        : "ring-1 ring-inset ring-white/[0.06]"
                    }`}
                  />
                </div>
              );
            })}
          </div>
        </div>

        <div
          className={`mt-2 grid ${gridCols} pr-12 text-center sm:pr-14 ${
            isModal ? "gap-3 px-1 sm:gap-6 sm:px-2" : "gap-4 px-2 sm:gap-10 sm:px-4"
          }`}
        >
          {bars.map((bar) => (
            <div key={bar.id} className="min-w-0">
              <p
                className={`flex items-center justify-center gap-1 truncate font-semibold leading-tight ${
                  bar.isToday
                    ? "text-[11px] text-[var(--wr-fg)] sm:text-xs"
                    : "text-[11px] text-[var(--wr-muted)] sm:text-xs"
                }`}
              >
                {bar.isToday ? (
                  <span
                    aria-hidden
                    className="size-1.5 shrink-0 rounded-full"
                    style={{
                      background: accentColor,
                      boxShadow: `0 0 8px ${accentColor}`,
                    }}
                  />
                ) : null}
                <span>{bar.label}</span>
              </p>
              <p
                className="mt-0.5 truncate text-[10px] leading-none tabular-nums"
                style={bar.isToday ? { color: withAlpha(accentColor, 0.9) } : undefined}
              >
                <span className={bar.isToday ? "font-semibold" : "text-[var(--wr-dim)]"}>
                  {bar.sublabel}
                </span>
              </p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
