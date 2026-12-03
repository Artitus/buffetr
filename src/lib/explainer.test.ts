import assert from "node:assert/strict";
import test from "node:test";
import {
  EXPLAINER_STORAGE_KEY,
  formatExplainerThesis,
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

test("formatExplainerThesis derives live ratio and peak comparison from Buffett value", () => {
  const high = formatExplainerThesis(248.2);
  assert.equal(high.readingPct, "248%");
  assert.equal(
    high.definitionLine,
    "US stock market cap divided by US GDP. At 248%, stocks are priced at ~2.5 years of everything the US produces."
  );
  assert.equal(
    high.peakLine,
    "Dot-com peaked at ~140–150%, 2021 at ~200%. 248% is past both."
  );

  const mid = formatExplainerThesis(172);
  assert.equal(mid.readingPct, "172%");
  assert.match(mid.peakLine, /172% is past dot-com\./);

  const low = formatExplainerThesis(92);
  assert.equal(low.readingPct, "92%");
  assert.match(low.peakLine, /Currently 92%\./);

  const missing = formatExplainerThesis(null);
  assert.equal(missing.readingPct, null);
  assert.equal(missing.definitionLine, "US stock market cap divided by US GDP.");
  assert.equal(missing.peakLine, "Dot-com peaked at ~140–150%, 2021 at ~200%.");
});
