export const EXPLAINER_STORAGE_KEY = "buffetr:first-visit-explainer-v1";

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

const listeners = new Set<() => void>();

export function subscribeExplainer(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function shouldShowFirstVisitExplainer(
  storage?: StorageLike | null
): boolean {
  const store =
    storage !== undefined
      ? storage
      : typeof window !== "undefined"
        ? window.localStorage
        : null;
  if (!store) return false;
  try {
    return store.getItem(EXPLAINER_STORAGE_KEY) !== "1";
  } catch {
    return false;
  }
}

export function readExplainerServer(): boolean {
  return false;
}

export interface ExplainerThesis {
  readingPct: string | null;
  definitionLine: string;
  peakLine: string;
}

export function formatExplainerThesis(
  buffettValue: number | null | undefined
): ExplainerThesis {
  if (
    buffettValue == null ||
    !Number.isFinite(buffettValue) ||
    buffettValue <= 0
  ) {
    return {
      readingPct: null,
      definitionLine: "US stock market cap divided by US GDP.",
      peakLine: "Dot-com peaked at ~140–150%, 2021 at ~200%.",
    };
  }
  const rounded = Math.round(buffettValue);
  const years = (buffettValue / 100).toFixed(1);
  const comparison =
    rounded > 200
      ? `${rounded}% is past both.`
      : rounded >= 150
        ? `${rounded}% is past dot-com.`
        : `Currently ${rounded}%.`;

  return {
    readingPct: `${rounded}%`,
    definitionLine: `US stock market cap divided by US GDP. At ${rounded}%, stocks are priced at ~${years} years of everything the US produces.`,
    peakLine: `Dot-com peaked at ~140–150%, 2021 at ~200%. ${comparison}`,
  };
}

export function markExplainerSeen(storage?: StorageLike | null): void {
  const store =
    storage !== undefined
      ? storage
      : typeof window !== "undefined"
        ? window.localStorage
        : null;
  if (store) {
    try {
      store.setItem(EXPLAINER_STORAGE_KEY, "1");
    } catch {
      /* storage unavailable */
    }
  }
  for (const listener of listeners) listener();
}
