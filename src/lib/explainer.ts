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
