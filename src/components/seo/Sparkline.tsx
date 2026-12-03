import type { SeriesPoint } from "@/lib/series";

const W = 600;
const H = 160;

export function Sparkline({
  points,
  color,
  label,
  bands,
}: {
  points: SeriesPoint[];
  color: string;
  label: string;
  /** Horizontal reference lines in data units. */
  bands?: number[];
}) {
  if (points.length < 2) return null;
  let min = Infinity;
  let max = -Infinity;
  for (const p of points) {
    min = Math.min(min, p.value);
    max = Math.max(max, p.value);
  }
  for (const b of bands ?? []) {
    min = Math.min(min, b);
    max = Math.max(max, b);
  }
  const span = max - min || 1;
  const y = (v: number) => H - 4 - ((v - min) / span) * (H - 8);
  const d = points
    .map((p, i) => `${((i / (points.length - 1)) * W).toFixed(1)},${y(p.value).toFixed(1)}`)
    .join(" ");

  return (
    <svg
      viewBox={`0 0 ${W} ${H}`}
      preserveAspectRatio="none"
      role="img"
      aria-label={label}
      className="block h-40 w-full"
    >
      <title>{label}</title>
      {(bands ?? []).map((b) => (
        <line
          key={b}
          x1={0}
          x2={W}
          y1={y(b)}
          y2={y(b)}
          stroke="var(--wr-border-bright)"
          strokeDasharray="4 6"
          vectorEffect="non-scaling-stroke"
        />
      ))}
      <polyline
        points={d}
        fill="none"
        stroke={color}
        strokeWidth={2}
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}
