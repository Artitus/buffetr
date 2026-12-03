import assert from "node:assert/strict";
import test from "node:test";
import type { SeriesMap, SeriesPoint } from "./series";
import {
  buildOverlay,
  chartDay,
  hoverReadings,
  stickerDate,
  trailingMean,
  type OverlayEntry,
} from "./overlay";

function entry(
  slug: OverlayEntry["slug"],
  name: string,
  actual: SeriesPoint[]
): OverlayEntry {
  return {
    slug,
    name,
    color: "#ffffff",
    correlation: null,
    points: actual.map((point) => ({ date: point.date, value: 50 })),
    actual,
    held: [],
  };
}

test("hover readings use each series' own units, not the 0-100 draw scale", () => {
  const lines = [
    entry("btc", "BTC", [
      { date: "2018-06-01", value: 6000 },
      { date: "2019-06-01", value: 9000 },
      { date: "2020-06-01", value: 12000 },
    ]),
    entry("buffett", "Buffett", [
      { date: "2018-01-01", value: 100 },
      { date: "2019-01-01", value: 150.4 },
      { date: "2020-01-01", value: 180 },
    ]),
  ];

  const onPrint = hoverReadings(lines, "2019-06-01");
  assert.deepEqual(
    onPrint.map((row) => [row.name, row.value]),
    [
      ["Buffett", "150"],
      ["BTC", "9,000"],
    ]
  );

  const between = hoverReadings(lines, "2019-03-01");
  assert.deepEqual(
    between.map((row) => [row.name, row.value]),
    [
      ["Buffett", "150"],
      ["BTC", "6,000"],
    ]
  );
});

test("a series with no line on that day is left out", () => {
  const lines = [
    entry("buffett", "Buffett", [
      { date: "2018-01-01", value: 100 },
      { date: "2020-01-01", value: 180 },
    ]),
    entry("fear", "Fear", [
      { date: "2019-01-01", value: 12 },
      { date: "2019-06-01", value: 80 },
    ]),
  ];

  assert.deepEqual(
    hoverReadings(lines, "2018-06-01").map((row) => row.name),
    ["Buffett"]
  );
  assert.deepEqual(hoverReadings(lines, "2020-06-01"), []);
});

test("the overlay keeps the real prints beside the normalized line", () => {
  const series: SeriesMap = {
    buffett_indicator: [
      { date: "2018-01-01", value: 100 },
      { date: "2019-01-01", value: 150 },
      { date: "2020-01-01", value: 180 },
    ],
    bitcoin: [
      { date: "2018-06-01", value: 6000 },
      { date: "2019-06-01", value: 9000 },
    ],
  };

  const { draw } = buildOverlay(series, "ALL", "#d5dde8");
  const buffett = draw.find((line) => line.slug === "buffett");
  assert.deepEqual(buffett?.actual, series.buffett_indicator);
  assert.notDeepEqual(
    buffett?.points.map((point) => point.value),
    series.buffett_indicator?.map((point) => point.value)
  );

  assert.deepEqual(
    hoverReadings(draw, "2019-06-01").map((row) => [row.name, row.value]),
    [
      ["Buffett", "150"],
      ["BTC", "9,000"],
    ]
  );
});

test("a held flat line still shows the real reading", () => {
  const series: SeriesMap = {
    buffett_indicator: [
      { date: "2018-01-01", value: 100 },
      { date: "2020-01-01", value: 194.889 },
    ],
  };
  const { draw } = buildOverlay(series, "1Y", "#d5dde8");
  const buffett = draw.find((line) => line.slug === "buffett");
  assert.ok(buffett);
  assert.ok(buffett.points.every((point) => point.value === 50));
  assert.equal(hoverReadings(draw, buffett.actual[0].date)[0]?.value, "195");
});

test("every series is held flat from its last print to today", () => {
  const series: SeriesMap = {
    buffett_indicator: [
      { date: "2018-01-01", value: 100 },
      { date: "2019-01-01", value: 150 },
      { date: "2020-01-01", value: 180 },
    ],
    bitcoin: [
      { date: "2018-06-01", value: 6000 },
      { date: "2019-06-01", value: 9000 },
    ],
  };
  const { draw, span } = buildOverlay(series, "ALL", "#d5dde8");
  const today = span?.to;
  assert.ok(today);
  assert.equal(span?.from, "2018-01-01");
  for (const line of draw) {
    assert.equal(line.held.length, 2);
    assert.equal(line.held[0].date, line.points.at(-1)?.date);
    assert.equal(line.held[1].date, today);
    assert.equal(line.held[0].value, line.held[1].value);
  }

  const later = hoverReadings(draw, "2021-03-01");
  assert.deepEqual(
    later.map((row) => [row.name, row.value, row.held]),
    [
      ["Buffett", "180", true],
      ["BTC", "9,000", true],
    ]
  );
  assert.equal(hoverReadings(draw, "2020-01-01")[0]?.held, false);
});

test("1Y spans the whole year even when nothing printed in it", () => {
  const series: SeriesMap = {
    buffett_indicator: [
      { date: "2018-01-01", value: 100 },
      { date: "2020-01-01", value: 194.889 },
    ],
  };
  const { draw, span } = buildOverlay(series, "1Y", "#d5dde8");
  assert.ok(span);
  assert.equal(draw[0]?.points[0]?.date, span.from);
  assert.equal(draw[0]?.held.at(-1)?.date, span.to);
});

test("fear draws a 30-day mean but hover shows the raw print", () => {
  const fear: SeriesPoint[] = [
    { date: "2019-01-01", value: 0 },
    { date: "2019-01-02", value: 100 },
    { date: "2019-01-03", value: 20 },
    { date: "2019-03-01", value: 80 },
  ];
  assert.deepEqual(
    trailingMean(fear, 30).map((point) => point.value),
    [0, 50, 40, 80]
  );

  const { draw } = buildOverlay({ fear_greed: fear }, "ALL", "#d5dde8");
  const line = draw.find((entry) => entry.slug === "fear");
  assert.ok(line);
  assert.deepEqual(line.actual, fear);
  assert.equal(hoverReadings(draw, "2019-01-02")[0]?.value, "100");
});

test("crosshair times become a short sticker date", () => {
  assert.equal(chartDay("2019-06-01"), "2019-06-01");
  assert.equal(chartDay({ year: 2019, month: 6, day: 1 }), "2019-06-01");
  assert.equal(chartDay(Date.UTC(2019, 5, 1) / 1000), "2019-06-01");
  assert.equal(chartDay(undefined), null);
  assert.equal(stickerDate("2019-06-01"), "Jun 1, 2019");
});
