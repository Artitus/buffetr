import assert from "node:assert/strict";
import test from "node:test";
import { fetchFredSeries, mapWithConcurrency } from "./fred";
import { fetchFredCsvSeries, parseFredCsv } from "./fred-csv";
import { fetchMetalsPrices } from "./metals";

test("parseFredCsv filters dates, skips dots/NaN, applies limit, and rejects HTML", () => {
  const csv = [
    "observation_date,T10Y2Y",
    "2026-11-20,0.18",
    "2026-11-21,.",
    "2026-11-24,0.22",
    "2026-11-25,0.24",
    "2026-11-26,0.25",
  ].join("\n");

  assert.deepEqual(parseFredCsv(csv, { startDate: "2026-11-24", endDate: "2026-11-25" }), [
    { date: "2026-11-24", value: 0.22 },
    { date: "2026-11-25", value: 0.24 },
  ]);

  assert.deepEqual(parseFredCsv(csv, { limit: 2 }), [
    { date: "2026-11-25", value: 0.24 },
    { date: "2026-11-26", value: 0.25 },
  ]);

  assert.throws(() => parseFredCsv("<html><body>Blocked</body></html>"));
});

test("mapWithConcurrency enforces concurrency limit and preserves order", async () => {
  let active = 0;
  let peak = 0;
  const results = await mapWithConcurrency([1, 2, 3, 4, 5], 2, async (n) => {
    active++;
    peak = Math.max(peak, active);
    await new Promise((r) => setTimeout(r, 10));
    active--;
    return n * 10;
  });

  assert.equal(peak, 2);
  assert.deepEqual(results, [10, 20, 30, 40, 50]);
});

test("fetchFredSeries uses api.stlouisfed.org when FRED_API_KEY is set and retries on 503", async () => {
  const prevKey = process.env.FRED_API_KEY;
  const origFetch = globalThis.fetch;
  const calls: string[] = [];

  process.env.FRED_API_KEY = "test-fred-key";
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const url = String(input);
    calls.push(url);
    if (calls.length === 1) {
      return new Response("unavailable", { status: 503 });
    }
    return new Response(
      JSON.stringify({
        observations: [
          { date: "2026-11-25", value: "0.24" },
          { date: "2026-11-26", value: "." },
        ],
      }),
      { status: 200, headers: { "Content-Type": "application/json" } }
    );
  }) as typeof fetch;

  try {
    const points = await fetchFredSeries("T10Y2Y", "2026-11-01", undefined, 100, {
      retries: 1,
      timeoutMs: 5000,
      noCache: true,
    });
    assert.deepEqual(points, [{ date: "2026-11-25", value: 0.24 }]);
    assert.equal(calls.length, 2);
    assert.ok(calls[0].startsWith("https://api.stlouisfed.org/fred/series/observations?"));
    assert.ok(calls[0].includes("api_key=test-fred-key"));
  } finally {
    globalThis.fetch = origFetch;
    if (prevKey === undefined) delete process.env.FRED_API_KEY;
    else process.env.FRED_API_KEY = prevKey;
  }
});

test("fetchFredCsvSeries rotates URL and header profile on retry", async () => {
  const origFetch = globalThis.fetch;
  const calls: Array<{ url: string; headers: Record<string, string> }> = [];

  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    calls.push({
      url: String(input),
      headers: (init?.headers as Record<string, string>) ?? {},
    });
    if (calls.length === 1) {
      throw new Error("timeout");
    }
    return new Response("observation_date,T10Y2Y\n2026-12-01,0.21\n", {
      status: 200,
    });
  }) as typeof fetch;

  try {
    const points = await fetchFredCsvSeries("T10Y2Y", {
      startDate: "2026-11-01",
      retries: 1,
      timeoutMs: 5000,
      noCache: true,
    });
    assert.deepEqual(points, [{ date: "2026-12-01", value: 0.21 }]);
    assert.equal(calls.length, 2);
    assert.equal(calls[0].url, "https://fred.stlouisfed.org/graph/fredgraph.csv?id=T10Y2Y");
    assert.equal(calls[0].headers["User-Agent"], undefined);
    assert.ok(calls[1].url.includes("cosd=2026-11-01"));
    assert.ok(calls[1].headers["User-Agent"]?.startsWith("curl/"));
  } finally {
    globalThis.fetch = origFetch;
  }
});

test("fetchMetalsPrices falls back to Yahoo COMEX futures when gold-api.com fails", async () => {
  const prevKey = process.env.GOLD_API_KEY;
  const origFetch = globalThis.fetch;
  delete process.env.GOLD_API_KEY;

  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const url = String(input);
    if (url.includes("api.gold-api.com")) {
      return new Response("error", { status: 503 });
    }
    if (url.includes("GC%3DF")) {
      return new Response(
        JSON.stringify({
          chart: { result: [{ meta: { regularMarketPrice: 3680.5, regularMarketTime: 1796286549 } }] },
        }),
        { status: 200 }
      );
    }
    if (url.includes("SI%3DF")) {
      return new Response(
        JSON.stringify({
          chart: { result: [{ meta: { regularMarketPrice: 45.5, regularMarketTime: 1796286549 } }] },
        }),
        { status: 200 }
      );
    }
    return new Response("not found", { status: 404 });
  }) as typeof fetch;

  try {
    const spot = await fetchMetalsPrices(5000);
    assert.ok(spot);
    assert.equal(spot.source, "yahoo_futures");
    assert.equal(spot.gold, 3680.5);
    assert.equal(spot.silver, 45.5);
  } finally {
    globalThis.fetch = origFetch;
    if (prevKey !== undefined) process.env.GOLD_API_KEY = prevKey;
  }
});
