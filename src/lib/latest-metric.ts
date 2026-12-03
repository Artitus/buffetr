export type LatestSource = "supabase" | "computed" | "historical_seed";

export interface LatestCandidate<
  T extends { recorded_at: string; value: number },
> {
  data: T;
  source: LatestSource;
}

/** Extract YYYY-MM-DD from an ISO date or timestamp; null if unparseable. */
export function recordedDay(recordedAt: string | null | undefined): string | null {
  if (!recordedAt) return null;
  const day = recordedAt.slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(day) ? day : null;
}

/**
 * Pick the freshest reading across candidates.
 * Earlier candidates win ties so callers pass them in preference order
 * (supabase, computed, historical_seed) while a strictly newer date always wins.
 */
export function pickFreshestLatest<
  T extends { recorded_at: string; value: number },
>(
  candidates: ReadonlyArray<LatestCandidate<T> | null | undefined>
): LatestCandidate<T> | null {
  let best: LatestCandidate<T> | null = null;
  let bestDay: string | null = null;

  for (const candidate of candidates) {
    if (!candidate) continue;
    if (!Number.isFinite(candidate.data.value)) continue;
    const day = recordedDay(candidate.data.recorded_at);
    if (!day) continue;
    if (!best || !bestDay || day > bestDay) {
      best = candidate;
      bestDay = day;
    }
  }

  return best;
}
