import assert from "node:assert/strict";
import test from "node:test";
import { buildOverlay } from "../overlay";
import { spliceSeries, type SeriesPoint } from "../series";
import { buildBuffettSeries, quarterEnd } from "./buffett";

test("quarterEnd maps a FRED quarter label to its last day", () => {
  assert.equal(quarterEnd("2026-04-01"), "2026-06-30");
  assert.equal(quarterEnd("2025-10-01"), "2025-12-31");
  assert.equal(quarterEnd("2024-01-01"), "2024-03-31");
});

test("buildBuffettSeries divides Z.1 equities by GDP, then nowcasts with the market", () => {
  const equities = [
    { date: "2026-01-01", value: 60_000_000 },
    { date: "2026-04-01", value: 80_000_000 },
  ];
  const gdp = [
    { date: "2026-01-01", value: 30_000 },
    { date: "2026-04-01", value: 32_000 },
    { date: "2026-07-01", value: 40_000 },
  ];
  const market = [
    { date: "2026-06-29", value: 90 },
    { date: "2026-06-30", value: 100 },
    { date: "2026-07-01", value: 110 },
    { date: "2026-12-02", value: 50 },
  ];
  const series = buildBuffettSeries(equities, gdp, market);
  assert.deepEqual(
    series.map((point) => [point.date, Math.round(point.value), point.metadata.source]),
    [
      ["2026-03-31", 200, "z1_gdp"],
      ["2026-06-30", 250, "z1_gdp"],
      ["2026-07-01", 220, "z1_gdp_sp500"],
      ["2026-12-02", 100, "z1_gdp_sp500"],
    ]
  );
});

test("buildBuffettSeries stays quarterly without a market print near the anchor", () => {
  const series = buildBuffettSeries(
    [{ date: "2026-04-01", value: 80_000_000 }],
    [{ date: "2026-04-01", value: 32_000 }],
    [{ date: "2026-05-01", value: 100 }, { date: "2026-07-01", value: 110 }]
  );
  assert.deepEqual(series.map((point) => point.date), ["2026-06-30"]);
});

test("spliceSeries keeps the base only before the tail starts", () => {
  const base = [
    { date: "1975-01-01", value: 41 },
    { date: "2019-01-01", value: 158 },
    { date: "2020-01-01", value: 194 },
  ];
  const tail = [
    { date: "2019-03-31", value: 150 },
    { date: "2026-12-02", value: 248 },
  ];
  assert.deepEqual(spliceSeries(base, tail), [
    { date: "1975-01-01", value: 41 },
    { date: "2019-01-01", value: 158 },
    ...tail,
  ]);
  assert.equal(spliceSeries(base, []), base);
});

function daysAgo(days: number): string {
  const date = new Date();
  date.setUTCDate(date.getUTCDate() - days);
  return date.toISOString().slice(0, 10);
}

test("1Y pairs a quarterly receipt with its print from before the window", () => {
  const buffett: SeriesPoint[] = [];
  for (let days = 330; days >= 0; days -= 7) {
    buffett.push({ date: daysAgo(days), value: 200 + (330 - days) / 10 });
  }
  const debt = [
    { date: daysAgo(420), value: 37 },
    { date: daysAgo(330), value: 38 },
    { date: daysAgo(240), value: 39 },
  ];
  const { legend } = buildOverlay(
    { buffett_indicator: buffett, federal_debt: debt },
    "1Y",
    "#ffffff"
  );
  const correlation = legend.find((entry) => entry.slug === "debt")?.correlation;
  assert.equal(typeof correlation, "number");
});
