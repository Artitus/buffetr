import assert from "node:assert/strict";
import test from "node:test";
import {
  ANALYTICS_EVENTS,
  ogHitProps,
  receiptTapProps,
  rssHitProps,
  sayingShuffleProps,
  shareTapProps,
} from "./analytics-events";

test("shareTapProps includes metric, verdict, saying, and index when present", () => {
  assert.deepEqual(
    shareTapProps({
      metric: "btc",
      verdict: "COOKED",
      saying: "Bitcoin thinks the moon pays interest.",
      sayingIndex: 20,
    }),
    {
      metric: "btc",
      verdict: "COOKED",
      saying: "Bitcoin thinks the moon pays interest.",
      saying_index: 20,
    }
  );
});

test("shareTapProps omits empty saying and negative index", () => {
  assert.deepEqual(
    shareTapProps({
      metric: "buffett",
      verdict: null,
      saying: "   ",
      sayingIndex: -1,
    }),
    { metric: "buffett" }
  );
});

test("shareTapProps clamps saying text to Vercel's 255-char property limit", () => {
  const props = shareTapProps({
    metric: "gold",
    verdict: "HOT",
    saying: "x".repeat(300),
    sayingIndex: 0,
  });
  assert.equal(typeof props.saying, "string");
  assert.equal((props.saying as string).length, 255);
});

test("receiptTapProps records metric and tap source", () => {
  assert.deepEqual(receiptTapProps("rates", "receipt"), {
    metric: "rates",
    source: "receipt",
  });
  assert.deepEqual(receiptTapProps("yield", "legend"), {
    metric: "yield",
    source: "legend",
  });
});

test("sayingShuffleProps defaults null band to COOKED", () => {
  assert.deepEqual(sayingShuffleProps(null, 1), {
    verdict: "COOKED",
    shuffles: 1,
  });
  assert.deepEqual(sayingShuffleProps("HOT", 3), {
    verdict: "HOT",
    shuffles: 3,
  });
});

test("rssHitProps and ogHitProps return valid flat primitive records", () => {
  assert.deepEqual(rssHitProps("alerts", 4), { source: "alerts", items: 4 });
  assert.deepEqual(
    ogHitProps({
      metric: "houses",
      verdict: "COOKED",
      saying: "Housing smiled and added a zero for fun.",
      sayingIndex: 33,
      fallback: false,
    }),
    {
      metric: "houses",
      verdict: "COOKED",
      has_saying: true,
      fallback: false,
      saying: "Housing smiled and added a zero for fun.",
      saying_index: 33,
    }
  );
  assert.deepEqual(
    ogHitProps({
      metric: "buffett",
      verdict: "COOKED",
      saying: null,
      sayingIndex: Number.NaN,
      fallback: true,
    }),
    {
      metric: "buffett",
      verdict: "COOKED",
      has_saying: false,
      fallback: true,
    }
  );
  assert.deepEqual(Object.values(ANALYTICS_EVENTS), [
    "share_tap",
    "receipt_tap",
    "saying_shuffle",
    "rss_hit",
    "og_hit",
  ]);
});
