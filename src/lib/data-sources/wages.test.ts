import assert from "node:assert/strict";
import test from "node:test";
import usWagesSeed from "../seed/historical/us_wages.json";
import wagesToGdpSeed from "../seed/historical/wages_to_gdp.json";
import {
  HISTORICAL_ERAS,
  computeBuffettTurningPoints,
  computeUsWagesMarkers,
  computeWagesToGdpMarkers,
  resolveEraBands,
} from "../historical-markers";
import {
  buildOverlay,
  hoverReadings,
  resolvePeakCallouts,
  selectionDelta,
} from "../overlay";
import { stickerNumber } from "../verdict";
import {
  WAGES_ANNUAL_SOURCE,
  WAGES_GDP_ANNUAL_SOURCE,
  WAGES_GDP_QUARTERLY_SOURCE,
  WAGES_INPUTS,
  WAGES_QUARTERLY_SOURCE,
  buildUsWagesSeries,
  buildWagesToGdpSeries,
} from "./wages";

test("buildUsWagesSeries splices annual 1929-1946 with quarterly 1947+ without overlap", () => {
  const annual = [
    { date: "1929-01-01", value: 50.46 },
    { date: "1933-01-01", value: 29.026 },
    { date: "1946-01-01", value: 112.005 },
    { date: "1947-01-01", value: 123.097 }, // replaced by quarterly WASCUR
    { date: "1948-01-01", value: 135.55 },
  ];
  const quarterly = [
    { date: "1947-01-01", value: 118.864 },
    { date: "1947-04-01", value: 121.258 },
    { date: "2026-07-01", value: 13552.819 },
  ];

  const series = buildUsWagesSeries(annual, quarterly);
  assert.deepEqual(
    series.map((p) => [p.date, p.value, p.metadata.source]),
    [
      ["1929-01-01", 50.46, WAGES_ANNUAL_SOURCE],
      ["1933-01-01", 29.026, WAGES_ANNUAL_SOURCE],
      ["1946-01-01", 112.005, WAGES_ANNUAL_SOURCE],
      ["1947-01-01", 118.864, WAGES_QUARTERLY_SOURCE],
      ["1947-04-01", 121.258, WAGES_QUARTERLY_SOURCE],
      ["2026-07-01", 13552.819, WAGES_QUARTERLY_SOURCE],
    ]
  );
});

test("buildWagesToGdpSeries matches nominal units and exact frequency for numerator and denominator", () => {
  const annualWages = [
    { date: "1929-01-01", value: 50.46 },
    { date: "1932-01-01", value: 30.514 },
    { date: "1943-01-01", value: 105.788 },
    { date: "1947-01-01", value: 123.097 }, // excluded once quarterly starts
    { date: "1945-01-01", value: 117.49 }, // missing annual GDP -> skipped
  ];
  const annualGdp = [
    { date: "1929-01-01", value: 104.556 },
    { date: "1932-01-01", value: 59.522 },
    { date: "1943-01-01", value: 203.082 },
    { date: "1947-01-01", value: 249.616 },
  ];
  const quarterlyWages = [
    { date: "1947-01-01", value: 118.864 },
    { date: "2026-07-01", value: 13552.819 },
    { date: "2026-10-01", value: 13700.0 }, // no matching Q4 GDP -> never divides stale GDP
  ];
  const quarterlyGdp = [
    { date: "1947-01-01", value: 243.164 },
    { date: "2026-07-01", value: 33067.806 },
  ];

  const ratio = buildWagesToGdpSeries(
    annualWages,
    annualGdp,
    quarterlyWages,
    quarterlyGdp
  );

  assert.equal(ratio.length, 5);
  assert.deepEqual(
    ratio.map((p) => [p.date, Number(p.value.toFixed(2)), p.metadata.source]),
    [
      ["1929-01-01", 48.26, WAGES_GDP_ANNUAL_SOURCE],
      ["1932-01-01", 51.27, WAGES_GDP_ANNUAL_SOURCE],
      ["1943-01-01", 52.09, WAGES_GDP_ANNUAL_SOURCE],
      ["1947-01-01", 48.88, WAGES_GDP_QUARTERLY_SOURCE],
      ["2026-07-01", 40.98, WAGES_GDP_QUARTERLY_SOURCE],
    ]
  );
  assert.equal(ratio[0].metadata.numerator, WAGES_INPUTS.ANNUAL_WAGES);
  assert.equal(ratio[0].metadata.denominator, WAGES_INPUTS.ANNUAL_GDP);
  assert.equal(ratio[3].metadata.numerator, WAGES_INPUTS.QUARTERLY_WAGES);
  assert.equal(ratio[3].metadata.denominator, WAGES_INPUTS.QUARTERLY_GDP);
});

test("wages and wages-to-gdp formatting, overlay readings, and pp selection delta", () => {
  assert.equal(stickerNumber("us_wages", 29.026), "29.0B");
  assert.equal(stickerNumber("us_wages", 545.1), "545B");
  assert.equal(stickerNumber("us_wages", 13552.819), "13.55T");
  assert.equal(stickerNumber("wages_to_gdp", 40.9849), "41.0%");
  assert.equal(stickerNumber("wages_to_gdp", 52.09), "52.1%");

  const { draw, legend, span } = buildOverlay(
    {
      buffett_indicator: [
        { date: "1970-03-31", value: 64.5 },
        { date: "2026-07-01", value: 250.7 },
      ],
      us_wages: [
        { date: "1929-01-01", value: 50.46 },
        { date: "1933-01-01", value: 29.026 },
        { date: "2026-07-01", value: 13552.819 },
      ],
      wages_to_gdp: [
        { date: "1929-01-01", value: 48.26 },
        { date: "1943-01-01", value: 52.09 },
        { date: "2026-07-01", value: 40.98 },
      ],
    },
    "ALL",
    "#fb4d5a"
  );

  assert.equal(span?.from, "1929-01-01");
  assert.ok(legend.some((e) => e.slug === "wages" && e.name === "Wages"));
  assert.ok(legend.some((e) => e.slug === "wages-gdp" && e.name === "Wages/GDP"));

  const depHover = hoverReadings(draw, "1933-06-01");
  assert.deepEqual(
    depHover.map((r) => [r.slug, r.value]),
    [
      ["wages", "29.0B"],
      ["wages-gdp", "48.3%"],
    ]
  );

  const delta = selectionDelta(draw, "wages-gdp", "1943-01-01", "2026-07-01");
  assert.equal(delta.seriesSlug, "wages-gdp");
  assert.equal(delta.changeLabel, "-11.1pp");
  assert.equal(delta.direction, "down");
});

test("committed historical seeds start in 1929 and capture verified BEA turning points", () => {
  assert.equal(usWagesSeed.points[0].date, "1929-01-01");
  assert.equal(wagesToGdpSeed.points[0].date, "1929-01-01");
  assert.equal(usWagesSeed.points.length, wagesToGdpSeed.points.length);
  assert.ok(usWagesSeed.points.length >= 337);

  const wgMarkers = computeWagesToGdpMarkers(wagesToGdpSeed.points);
  const byId = new Map(wgMarkers.map((m) => [m.id, m]));
  assert.equal(byId.get("wg-depression")?.date, "1932-01-01");
  assert.equal(byId.get("wg-wwii")?.date, "1943-01-01");
  assert.equal(byId.get("wg-1970")?.date, "1970-01-01");
  assert.equal(byId.get("wg-dotcom")?.date, "2001-01-01");
  assert.equal(byId.get("wg-gfc-trough")?.date, "2013-10-01");
  assert.equal(byId.get("wg-covid")?.date, "2020-04-01");
  assert.equal(byId.get("wg-record-low")?.date, "2026-07-01");

  const wageMarkers = computeUsWagesMarkers(usWagesSeed.points);
  assert.equal(
    wageMarkers.find((m) => m.id === "wages-depression")?.date,
    "1933-01-01"
  );
  assert.equal(
    wageMarkers.find((m) => m.id === "wages-covid")?.date,
    "2020-04-01"
  );
});

test("resolveEraBands and resolvePeakCallouts prevent collisions on desktop and phone widths", () => {
  assert.ok(HISTORICAL_ERAS.some((e) => e.id === "depression"));
  assert.ok(HISTORICAL_ERAS.some((e) => e.id === "wwii"));
  assert.ok(HISTORICAL_ERAS.some((e) => e.id === "stagflation"));
  assert.ok(HISTORICAL_ERAS.some((e) => e.id === "dotcom"));
  assert.ok(HISTORICAL_ERAS.some((e) => e.id === "gfc"));
  assert.ok(HISTORICAL_ERAS.some((e) => e.id === "covid"));

  // Desktop 1280px: all 6 era bands fit cleanly without overlapping labels
  const desktopBands = resolveEraBands(
    [
      { id: "depression", label: "Great Depression", shortLabel: "'29–'33", leftX: 0, rightX: 60, priority: 1 },
      { id: "wwii", label: "WWII", shortLabel: "WWII", leftX: 165, rightX: 215, priority: 2 },
      { id: "stagflation", label: "Late '60s–'70s", shortLabel: "'70s", leftX: 525, rightX: 600, priority: 3 },
      { id: "dotcom", label: "Dot-com", shortLabel: "'00", leftX: 930, rightX: 965, priority: 2 },
      { id: "gfc", label: "2008 GFC", shortLabel: "'08 GFC", leftX: 1030, rightX: 1055, priority: 1 },
      { id: "covid", label: "COVID-19", shortLabel: "'20", leftX: 1185, rightX: 1198, priority: 2 },
    ],
    1280,
    false
  );
  assert.equal(desktopBands.length, 6);
  const desktopLabeled = desktopBands.filter((b) => b.label !== null);
  assert.ok(desktopLabeled.length >= 5);
  for (let i = 0; i < desktopLabeled.length; i++) {
    for (let j = i + 1; j < desktopLabeled.length; j++) {
      const a = desktopLabeled[i];
      const b = desktopLabeled[j];
      const overlaps =
        a.labelLeft < b.labelLeft + b.labelWidth &&
        a.labelLeft + a.labelWidth > b.labelLeft;
      assert.equal(overlaps, false, `Era labels ${a.id} and ${b.id} overlapped`);
    }
  }

  // Mobile 390px: bands stay visible, crowded labels drop cleanly by priority
  const mobileBands = resolveEraBands(
    [
      { id: "depression", label: "Great Depression", shortLabel: "'29–'33", leftX: 0, rightX: 18, priority: 1 },
      { id: "wwii", label: "WWII", shortLabel: "WWII", leftX: 50, rightX: 66, priority: 2 },
      { id: "stagflation", label: "Late '60s–'70s", shortLabel: "'70s", leftX: 162, rightX: 184, priority: 3 },
      { id: "dotcom", label: "Dot-com", shortLabel: "'00", leftX: 282, rightX: 292, priority: 2 },
      { id: "gfc", label: "2008 GFC", shortLabel: "'08 GFC", leftX: 312, rightX: 320, priority: 1 },
      { id: "covid", label: "COVID-19", shortLabel: "'20", leftX: 360, rightX: 364, priority: 2 },
    ],
    390,
    true
  );
  assert.equal(mobileBands.length, 6);
  const mobileLabeled = mobileBands.filter((b) => b.label !== null);
  assert.ok(mobileLabeled.length >= 3);
  for (let i = 0; i < mobileLabeled.length; i++) {
    for (let j = i + 1; j < mobileLabeled.length; j++) {
      const a = mobileLabeled[i];
      const b = mobileLabeled[j];
      const overlaps =
        a.labelLeft < b.labelLeft + b.labelWidth &&
        a.labelLeft + a.labelWidth > b.labelLeft;
      assert.equal(overlaps, false, `Mobile era labels ${a.id} and ${b.id} overlapped`);
    }
  }

  // Troughs place below the dot and peaks above the dot; priority beats order
  const callouts = resolvePeakCallouts(
    [
      { id: "low-prio", text: "Secondary 42%", x: 600, y: 200, labelWidth: 96, kind: "peak", priority: 5 },
      { id: "high-prio", text: "WWII peak 52.1%", x: 608, y: 202, labelWidth: 108, kind: "peak", priority: 1 },
      { id: "trough", text: "GFC low 69%", x: 900, y: 310, labelWidth: 86, kind: "trough", priority: 2 },
    ],
    1240,
    460,
    false
  );
  assert.equal(callouts.length, 2);
  assert.equal(callouts[0].id, "high-prio");
  assert.ok(callouts[0].labelTop < callouts[0].dotY);
  assert.equal(callouts[1].id, "trough");
  assert.ok(callouts[1].labelTop > callouts[1].dotY);

  // Buffett turning points keep canonical dotcom/peak2021 IDs plus GFC low
  const buffettPts = computeBuffettTurningPoints([
    { date: "1982-06-30", value: 32.2 },
    { date: "2000-03-31", value: 162.6 },
    { date: "2009-03-31", value: 69.0 },
    { date: "2021-12-31", value: 218.7 },
  ]);
  assert.deepEqual(
    buffettPts.map((p) => p.id),
    ["volcker-1982", "dotcom", "gfc-2009", "peak2021"]
  );
});
