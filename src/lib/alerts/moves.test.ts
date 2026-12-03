import assert from "node:assert/strict";
import test from "node:test";
import { composeRssFeed } from "./compose";
import { detectMoves, detectReceiptMoves } from "./moves";

function daily(start: string, values: number[]) {
  const date = new Date(`${start}T00:00:00Z`);
  return values.map((value) => {
    const point = { date: date.toISOString().slice(0, 10), value };
    date.setUTCDate(date.getUTCDate() + 1);
    return point;
  });
}

test("Buffett band flip is one alert with the number, both words and a deep link", () => {
  const moves = detectReceiptMoves("buffett", [
    { date: "2026-04-01", value: 138.2 },
    { date: "2026-07-01", value: 141.6 },
  ]);
  assert.equal(moves.length, 1);
  assert.equal(moves[0].kind, "band");
  assert.match(moves[0].line, /^Buffett 142\. COOKED\. Was HOT\. /);
  assert.equal(moves[0].url, "https://buffetr.com/?m=buffett");
});

test("a day move fires on its own and suppresses the week alert for that print", () => {
  const moves = detectReceiptMoves("btc", daily("2026-11-01", [
    100_000, 100_000, 100_000, 100_000, 100_000, 100_000, 100_000, 90_000,
  ]));
  assert.deepEqual(moves.map((m) => m.kind), ["day"]);
  assert.match(moves[0].line, /^BTC 90,000\. -10\.0% in a day\. /);
});

test("a slow slide fires one week alert, not one per day", () => {
  const values = [100, 98, 96, 94, 92, 90, 88, 86, 84, 82, 80, 78, 76];
  const moves = detectReceiptMoves("btc", daily("2026-11-01", values.map((v) => v * 1000)));
  assert.equal(moves.filter((m) => m.kind === "week").length, 1);
  assert.equal(moves.filter((m) => m.kind === "day").length, 0);
});

test("small moves and sparse prints stay quiet", () => {
  assert.deepEqual(detectReceiptMoves("rates", daily("2026-11-01", [7.1, 7.15, 7.2])), []);
  assert.deepEqual(
    detectReceiptMoves("houses", [
      { date: "2026-08-01", value: 300 },
      { date: "2026-09-01", value: 330 },
    ]),
    []
  );
});

test("rate receipts use percentage points and fear uses points", () => {
  const [yieldMove] = detectReceiptMoves("yield", daily("2026-11-01", [0.1, 0.3]));
  assert.match(yieldMove.line, /^10Y-2Y 0\.30%\. \+0\.20pp in a day\. /);
  const [fearMove] = detectReceiptMoves("fear", daily("2026-11-01", [40, 15]));
  assert.match(fearMove.line, /^Fear 15\. -25 pts in a day\. /);
});

test("feed is newest first and escapes XML", () => {
  const moves = detectMoves({
    fear: daily("2026-11-01", [40, 15]),
    btc: daily("2026-11-05", [100, 120]),
  });
  assert.deepEqual(moves.map((m) => m.slug), ["btc", "fear"]);
  const xml = composeRssFeed(
    [{ id: "x:day:2026-11-02", slug: "btc", day: "2026-11-02", line: "A & B <c>", url: "https://buffetr.com/?m=btc" }],
    new Date("2026-11-03T00:00:00Z")
  );
  assert.match(xml, /<title>A &amp; B &lt;c&gt;<\/title>/);
  assert.match(xml, /<link>https:\/\/buffetr\.com\/\?m=btc<\/link>/);
});
