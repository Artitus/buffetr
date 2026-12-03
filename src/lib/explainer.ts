import type { BuffettPeaks } from "@/lib/buffett-peaks";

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
  buffettValue: number | null | undefined,
  peaks?: BuffettPeaks | null
): ExplainerThesis {
  const dot = peaks?.dotCom ?? null;
  const p21 = peaks?.peak2021 ?? null;
  const dotText = dot ? `${dot.rounded}% (${dot.monthLabel})` : "dot-com";
  const p21Text = p21 ? `${p21.rounded}% (${p21.monthLabel})` : "2021";

  const hasValidValue =
    buffettValue != null && Number.isFinite(buffettValue) && buffettValue > 0;

  if (!hasValidValue) {
    return {
      readingPct: null,
      definitionLine: "US stock market cap divided by US GDP.",
      peakLine:
        dot && p21
          ? `Dot-com peaked at ${dotText}, 2021 at ${p21Text}.`
          : "Both the dot-com and 2021 peaks ended in sharp drawdowns.",
    };
  }

  const rounded = Math.round(buffettValue);
  const years = (buffettValue / 100).toFixed(1);

  let peakLine: string;
  if (dot && p21) {
    const past21 = rounded > p21.rounded;
    const pastDot = rounded > dot.rounded;
    if (past21 && pastDot) {
      peakLine = `At ${rounded}%, stocks sit past dot-com (${dot.rounded}%) and 2021 (${p21.rounded}%).`;
    } else if (pastDot) {
      peakLine = `At ${rounded}%, stocks sit past dot-com (${dot.rounded}%) and below 2021 (${p21.rounded}%).`;
    } else {
      peakLine = `Dot-com peaked at ${dot.rounded}%, 2021 at ${p21.rounded}%. Currently ${rounded}%.`;
    }
  } else {
    peakLine = `Currently ${rounded}% of US GDP.`;
  }

  return {
    readingPct: `${rounded}%`,
    definitionLine: `US market cap ÷ GDP. At ${rounded}%, stocks equal ${years}× annual US output.`,
    peakLine,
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
