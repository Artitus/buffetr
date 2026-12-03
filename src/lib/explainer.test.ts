import assert from "node:assert/strict";
import test from "node:test";
import {
  EXPLAINER_STORAGE_KEY,
  markExplainerSeen,
  readExplainerServer,
  shouldShowFirstVisitExplainer,
  subscribeExplainer,
  type StorageLike,
} from "./explainer";

function memoryStorage(initial: Record<string, string> = {}): StorageLike {
  const map = new Map<string, string>(Object.entries(initial));
  return {
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => {
      map.set(key, value);
    },
  };
}

test("first-visit explainer shows once for new visitors and stays dismissed", () => {
  const store = memoryStorage();
  assert.equal(shouldShowFirstVisitExplainer(store), true);
  assert.equal(readExplainerServer(), false);

  let notified = 0;
  const unsub = subscribeExplainer(() => {
    notified += 1;
  });
  markExplainerSeen(store);
  unsub();

  assert.equal(notified, 1);
  assert.equal(store.getItem(EXPLAINER_STORAGE_KEY), "1");
  assert.equal(shouldShowFirstVisitExplainer(store), false);
});

test("first-visit explainer degrades safely when storage is unavailable or throws", () => {
  assert.equal(shouldShowFirstVisitExplainer(null), false);

  const throwing: StorageLike = {
    getItem: () => {
      throw new Error("blocked");
    },
    setItem: () => {
      throw new Error("blocked");
    },
  };
  assert.equal(shouldShowFirstVisitExplainer(throwing), false);
  assert.doesNotThrow(() => markExplainerSeen(throwing));
});
