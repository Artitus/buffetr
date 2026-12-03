import assert from "node:assert/strict";
import test from "node:test";
import type { SeriesMap, SeriesPoint } from "./series";
import {
  BUFFETT_DEATH_DATE,
  BUFFETT_DEATH_LABEL,
  buildOverlay,
  chartDay,
  edgeReadingAt,
  formatSelectionDates,
  formatWindowLabel,
  hoverReadings,
  interpolatedValueOn,
  legendForWindow,
  matchPresetRange,
  presetSpan,
  resolveMarkerLayout,
  resolvePeakCallouts,
  selectionDelta,
  stickerDate,
  trailingMean,
  type OverlayEntry,
} from "./overlay";
import {
  parseHiddenSlugs,
  serializeHiddenSlugs,
  soloHiddenSlugs,
  toggleHiddenSlug,
  type ReceiptSlug,
} from "./verdict";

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

test("presetSpan and matchPresetRange stay in sync with zoomed and panned windows", () => {
  const full = { from: "1970-01-01", to: "2026-12-03" };
  const today = "2026-12-03";

  assert.deepEqual(presetSpan("ALL", full, today), full);
  assert.deepEqual(presetSpan("1Y", full, today), { from: "2025-12-03", to: "2026-12-03" });
  assert.deepEqual(presetSpan("5Y", full, today), { from: "2021-12-03", to: "2026-12-03" });

  assert.equal(matchPresetRange(null, full, today), "ALL");
  assert.equal(matchPresetRange({ from: "1970-01-01", to: "2026-12-03" }, full, today), "ALL");
  assert.equal(matchPresetRange({ from: "2025-12-05", to: "2026-12-03" }, full, today), "1Y");
  assert.equal(matchPresetRange({ from: "2021-12-10", to: "2026-12-03" }, full, today), "5Y");
  // Custom zoom (6 months)
  assert.equal(matchPresetRange({ from: "2026-06-01", to: "2026-12-03" }, full, today), null);
  // Historical pan (1Y duration, but ending in 2021, not today)
  assert.equal(matchPresetRange({ from: "2020-12-03", to: "2021-12-03" }, full, today), null);
});

test("legendForWindow recomputes Pearson correlations and sorts for the visible window", () => {
  const series: SeriesMap = {
    buffett_indicator: [
      { date: "2010-01-01", value: 80 },
      { date: "2010-04-01", value: 90 },
      { date: "2010-07-01", value: 100 },
      { date: "2020-01-01", value: 140 },
      { date: "2020-04-01", value: 160 },
      { date: "2020-07-01", value: 180 },
    ],
    // Positively correlated in 2010, negatively correlated in 2020
    mortgage_rate: [
      { date: "2010-01-01", value: 4.0 },
      { date: "2010-04-01", value: 5.0 },
      { date: "2010-07-01", value: 6.0 },
      { date: "2020-01-01", value: 5.0 },
      { date: "2020-04-01", value: 4.0 },
      { date: "2020-07-01", value: 3.0 },
    ],
    // Only exists in 2020, positively correlated there
    bitcoin: [
      { date: "2020-01-01", value: 7000 },
      { date: "2020-04-01", value: 9000 },
      { date: "2020-07-01", value: 11000 },
    ],
  };

  const full = buildOverlay(series, "ALL", "#d5dde8");

  const in2010 = legendForWindow(full.legend, series, {
    from: "2010-01-01",
    to: "2010-12-31",
  });
  assert.equal(in2010[0]?.slug, "buffett");
  assert.equal(in2010[1]?.slug, "rates");
  assert.ok((in2010[1]?.correlation ?? 0) > 0.99);
  assert.equal(in2010.find((item) => item.slug === "btc")?.correlation, null);

  const in2020 = legendForWindow(full.legend, series, {
    from: "2020-01-01",
    to: "2020-12-31",
  });
  assert.equal(in2020[0]?.slug, "buffett");
  assert.equal(in2020[1]?.slug, "btc");
  assert.ok((in2020[1]?.correlation ?? 0) > 0.99);
  assert.ok((in2020.find((item) => item.slug === "rates")?.correlation ?? 0) < -0.99);
});

test("interpolatedValueOn and edgeReadingAt track visible right-edge values while panned", () => {
  const points: SeriesPoint[] = [
    { date: "2020-01-01", value: 0 },
    { date: "2020-01-11", value: 100 },
  ];
  const held: SeriesPoint[] = [
    { date: "2020-01-11", value: 100 },
    { date: "2026-12-03", value: 100 },
  ];
  assert.equal(interpolatedValueOn(points, held, "2019-12-31"), null);
  assert.equal(interpolatedValueOn(points, held, "2020-01-01"), 0);
  assert.equal(interpolatedValueOn(points, held, "2020-01-06"), 50);
  assert.equal(interpolatedValueOn(points, held, "2023-06-01"), 100);
  assert.equal(interpolatedValueOn(points, held, "2027-01-01"), null);

  const line: OverlayEntry = {
    slug: "btc",
    name: "BTC",
    color: "#f7931a",
    correlation: null,
    points,
    actual: [
      { date: "2020-01-01", value: 7000 },
      { date: "2020-01-11", value: 9000 },
    ],
    held,
  };
  assert.equal(edgeReadingAt(line, "2019-12-01"), null);
  assert.deepEqual(edgeReadingAt(line, "2020-01-06"), {
    drawValue: 50,
    label: "7,000",
  });
  assert.deepEqual(edgeReadingAt(line, "2026-12-03"), {
    drawValue: 100,
    label: "9,000",
  });
});

test("formatWindowLabel formats multi-year, same-year, and same-month ranges", () => {
  assert.equal(
    formatWindowLabel({ from: "2018-03-01", to: "2022-11-15" }),
    "Mar '18 – Nov '22"
  );
  assert.equal(
    formatWindowLabel({ from: "2024-01-01", to: "2024-08-15" }),
    "Jan – Aug '24"
  );
  assert.equal(
    formatWindowLabel({ from: "2024-05-02", to: "2024-05-28" }),
    "May 2 – 28, '24"
  );
});

test("parseHiddenSlugs, serializeHiddenSlugs, toggleHiddenSlug, and soloHiddenSlugs handle URL state and solo toggle", () => {
  assert.deepEqual(parseHiddenSlugs(null), []);
  assert.deepEqual(parseHiddenSlugs("yield, fear, bogus, FEAR, buffett"), [
    "buffett",
    "fear",
    "yield",
  ]);
  assert.equal(
    serializeHiddenSlugs(new Set<ReceiptSlug>(["yield", "fear"])),
    "fear,yield"
  );
  assert.equal(serializeHiddenSlugs(new Set()), "");

  const afterHide = toggleHiddenSlug(new Set(), "buffett");
  assert.deepEqual([...afterHide], ["buffett"]);
  const afterUnhide = toggleHiddenSlug(afterHide, "buffett");
  assert.equal(afterUnhide.size, 0);

  const avail: ReceiptSlug[] = ["buffett", "btc", "gold", "fear"];
  const soloBtc = soloHiddenSlugs(new Set(), "btc", avail);
  assert.deepEqual([...soloBtc], ["buffett", "gold", "fear"]);
  // Soloing an already-soloed series restores all lines
  const restored = soloHiddenSlugs(soloBtc, "btc", avail);
  assert.equal(restored.size, 0);
});

test("hoverReadings omits hidden series including Buffett", () => {
  const lines = [
    entry("buffett", "Buffett", [{ date: "2024-01-01", value: 180 }]),
    entry("btc", "BTC", [{ date: "2024-01-01", value: 45000 }]),
    entry("gold", "Gold", [{ date: "2024-01-01", value: 2100 }]),
  ];
  const rows = hoverReadings(
    lines,
    "2024-01-01",
    new Set<ReceiptSlug>(["buffett", "gold"])
  );
  assert.deepEqual(
    rows.map((r) => r.slug),
    ["btc"]
  );
});

test("selectionDelta computes start-to-end date, % change, pp change for 10Y-2Y, and skips hidden focus", () => {
  assert.equal(formatSelectionDates("2020-03-15", "2021-11-08"), "Mar 15 '20 – Nov 8 '21");
  assert.equal(formatSelectionDates("2024-11-08", "2024-03-15"), "Mar 15 – Nov 8, '24");
  assert.equal(formatSelectionDates("2024-05-02", "2024-05-19"), "May 2 – 19, '24");

  const lines = [
    entry("yield", "10Y-2Y", [
      { date: "2023-01-01", value: -0.5 },
      { date: "2024-01-01", value: 0.42 },
    ]),
    entry("btc", "BTC", [
      { date: "2023-01-01", value: 20000 },
      { date: "2024-01-01", value: 40000 },
    ]),
    entry("buffett", "Buffett", [
      { date: "2023-01-01", value: 200 },
      { date: "2024-01-01", value: 160 },
    ]),
  ];

  // Reversed drag order auto-sorts chronologically
  const down = selectionDelta(lines, "buffett", "2024-01-01", "2023-01-01");
  assert.equal(down.seriesSlug, "buffett");
  assert.equal(down.changeLabel, "-20.0%");
  assert.equal(down.direction, "down");

  // Yield curve crosses zero -> signed percentage points instead of bogus %
  const spread = selectionDelta(lines, "yield", "2023-01-01", "2024-01-01");
  assert.equal(spread.changeLabel, "+0.92pp");
  assert.equal(spread.direction, "up");

  // If focused metric is hidden, falls back to visible series
  const fallback = selectionDelta(
    lines,
    "buffett",
    "2023-01-01",
    "2024-01-01",
    new Set<ReceiptSlug>(["buffett"])
  );
  assert.equal(fallback.seriesSlug, "btc");
  assert.equal(fallback.changeLabel, "+100%");
  assert.equal(fallback.direction, "up");
});

test("Buffett death event marker uses 2026-12-01 and flips label cleanly inside plot bounds", () => {
  assert.equal(BUFFETT_DEATH_DATE, "2026-12-01");
  assert.equal(BUFFETT_DEATH_LABEL, "Buffett died");

  // Off-screen coordinates hide the marker
  assert.equal(resolveMarkerLayout(null, 400), null);
  assert.equal(resolveMarkerLayout(-20, 400), null);
  assert.equal(resolveMarkerLayout(420, 400), null);
  assert.equal(resolveMarkerLayout(100, 0), null);

  // Near right edge (e.g. ALL / 1Y view): flips label left of the line and stays in bounds
  const nearRight = resolveMarkerLayout(388, 390, 92);
  assert.ok(nearRight);
  assert.equal(nearRight.lineX, 388);
  assert.equal(nearRight.alignRight, true);
  assert.ok(nearRight.labelLeft >= 6);
  assert.ok(nearRight.labelLeft + 92 <= 384);

  // Near left / middle-left when zoomed: places label right of the line
  const nearLeft = resolveMarkerLayout(120, 390, 92);
  assert.ok(nearLeft);
  assert.equal(nearLeft.lineX, 120);
  assert.equal(nearLeft.alignRight, false);
  assert.equal(nearLeft.labelLeft, 126);

  // Right-edge boundary x === width clamps hairline inside canvas by 1px
  const atEdge = resolveMarkerLayout(390, 390, 92);
  assert.ok(atEdge);
  assert.equal(atEdge.lineX, 389);
});

test("resolvePeakCallouts places Dot-com and 2021 labels cleanly without collisions", () => {
  const desktop = resolvePeakCallouts(
    [
      { id: "dotcom", text: "Dot-com 163%", x: 640, y: 220, labelWidth: 90 },
      { id: "peak2021", text: "2021 219%", x: 1120, y: 110, labelWidth: 74 },
    ],
    1240,
    460,
    false
  );
  assert.equal(desktop.length, 2);
  assert.equal(desktop[0].id, "dotcom");
  assert.equal(desktop[1].id, "peak2021");
  // Stays clear of right-edge tag gutter
  assert.ok(desktop[1].labelLeft + desktop[1].width <= 1240 - 52);

  // Drops a callout that lands inside the desktop top-left legend
  const inLegend = resolvePeakCallouts(
    [{ id: "dotcom", text: "Dot-com 163%", x: 80, y: 90, labelWidth: 90 }],
    1240,
    460,
    false
  );
  assert.equal(inLegend.length, 0);

  // Drops overlapping second callout instead of stacking messy text
  const overlapping = resolvePeakCallouts(
    [
      { id: "dotcom", text: "'00 163%", x: 200, y: 120, labelWidth: 64 },
      { id: "peak2021", text: "'21 219%", x: 215, y: 122, labelWidth: 64 },
    ],
    390,
    380,
    true
  );
  assert.equal(overlapping.length, 1);
});
