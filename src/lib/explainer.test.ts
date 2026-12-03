import assert from "node:assert/strict";
import test from "node:test";
import buffettSeed from "./seed/historical/buffett_indicator.json";
import { computeBuffettPeaks, formatPeakMonth, formatSignedPp } from "./buffett-peaks";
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

test("computeBuffettPeaks derives real Dot-com and 2021 peaks from historical series", () => {
  const peaks = computeBuffettPeaks(buffettSeed.points);
  assert.ok(peaks.dotCom);
  assert.equal(peaks.dotCom.date, "2000-03-31");
  assert.equal(peaks.dotCom.monthLabel, "Mar 2000");
  assert.equal(peaks.dotCom.rounded, 163);

  assert.ok(peaks.peak2021);
  assert.equal(peaks.peak2021.date, "2021-12-31");
  assert.equal(peaks.peak2021.monthLabel, "Dec 2021");
  assert.equal(peaks.peak2021.rounded, 219);

  assert.ok(peaks.today);
  assert.equal(peaks.today.rounded, 248);
  assert.equal(peaks.vsDotComPts, 85);
  assert.equal(peaks.vs2021Pts, 29);
  assert.equal(peaks.summaryBadge, "+29pp vs '21 · +85pp vs '00");
  assert.equal(peaks.cookedThreshold, 140);
  assert.ok(peaks.scaleMax > peaks.today.value);

  assert.equal(formatPeakMonth("2000-03-31"), "Mar 2000");
  assert.equal(formatPeakMonth(null), "Live");
  assert.equal(formatSignedPp(12), "+12pp");
  assert.equal(formatSignedPp(-5), "-5pp");
  assert.equal(formatSignedPp(0), "0pp");
});

test("formatExplainerThesis derives live ratio and peak comparison from real Buffett peaks", () => {
  const peaks = computeBuffettPeaks(buffettSeed.points);

  const high = formatExplainerThesis(248.2, peaks);
  assert.equal(high.readingPct, "248%");
  assert.equal(
    high.definitionLine,
    "US market cap ÷ GDP. At 248%, stocks equal 2.5× annual US output."
  );
  assert.equal(
    high.peakLine,
    "At 248%, stocks sit past dot-com (163%) and 2021 (219%)."
  );

  const mid = formatExplainerThesis(172, peaks);
  assert.equal(mid.readingPct, "172%");
  assert.equal(
    mid.peakLine,
    "At 172%, stocks sit past dot-com (163%) and below 2021 (219%)."
  );

  const low = formatExplainerThesis(92, peaks);
  assert.equal(low.readingPct, "92%");
  assert.equal(
    low.peakLine,
    "Dot-com peaked at 163%, 2021 at 219%. Currently 92%."
  );

  const missing = formatExplainerThesis(null, peaks);
  assert.equal(missing.readingPct, null);
  assert.equal(missing.definitionLine, "US stock market cap divided by US GDP.");
  assert.equal(
    missing.peakLine,
    "Dot-com peaked at 163% (Mar 2000), 2021 at 219% (Dec 2021)."
  );
});
