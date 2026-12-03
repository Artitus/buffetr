import assert from "node:assert/strict";
import test from "node:test";
import { pickFreshestLatest, recordedDay } from "./latest-metric";

function row(recorded_at: string, value: number) {
  return { recorded_at, value };
}

test("recordedDay extracts YYYY-MM-DD from ISO timestamps and rejects invalid strings", () => {
  assert.equal(recordedDay("2020-01-01T00:00:00+00:00"), "2020-01-01");
  assert.equal(recordedDay("2026-12-02T00:00:00.000Z"), "2026-12-02");
  assert.equal(recordedDay("2026-12-02"), "2026-12-02");
  assert.equal(recordedDay(""), null);
  assert.equal(recordedDay(null), null);
  assert.equal(recordedDay("not-a-date"), null);
});

test("prefers seed tail over a stale Supabase row", () => {
  const picked = pickFreshestLatest([
    { source: "supabase", data: row("2020-01-01T00:00:00+00:00", 194.889) },
    null,
    { source: "historical_seed", data: row("2026-12-02T00:00:00.000Z", 247.955) },
  ]);
  assert.equal(picked?.source, "historical_seed");
  assert.equal(picked?.data.value, 247.955);
});

test("prefers computed tail when strictly fresher than both Supabase and seed", () => {
  const picked = pickFreshestLatest([
    { source: "supabase", data: row("2020-01-01T00:00:00+00:00", 194.889) },
    { source: "computed", data: row("2026-12-03T00:00:00.000Z", 249.1) },
    { source: "historical_seed", data: row("2026-12-02T00:00:00.000Z", 247.955) },
  ]);
  assert.equal(picked?.source, "computed");
  assert.equal(picked?.data.value, 249.1);
});

test("prefers Supabase when fresher than or tied with seed/computed", () => {
  const fresher = pickFreshestLatest([
    { source: "supabase", data: row("2026-12-03T00:00:00+00:00", 59984.84) },
    null,
    { source: "historical_seed", data: row("2026-11-25T00:00:00.000Z", 56000) },
  ]);
  assert.equal(fresher?.source, "supabase");
  assert.equal(fresher?.data.value, 59984.84);

  const tied = pickFreshestLatest([
    { source: "supabase", data: row("2026-11-25T00:00:00+00:00", 7.21) },
    null,
    { source: "historical_seed", data: row("2026-11-25T00:00:00.000Z", 7.21) },
  ]);
  assert.equal(tied?.source, "supabase");
});

test("ignores non-finite values and returns null when no valid candidates exist", () => {
  const picked = pickFreshestLatest([
    { source: "supabase", data: row("2026-12-03T00:00:00+00:00", Number.NaN) },
    { source: "historical_seed", data: row("2026-12-02T00:00:00.000Z", 247.955) },
  ]);
  assert.equal(picked?.source, "historical_seed");
  assert.equal(pickFreshestLatest([null, undefined]), null);
});
