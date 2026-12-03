import { getAnonClient, getServiceClient } from "@/lib/supabase";
import { normalizeSeries, type SeriesPoint } from "@/lib/series";
import { loadHistoricalSeed } from "@/lib/seed/load-historical";
import { RECEIPTS, type ReceiptSlug } from "@/lib/verdict";
import type { FeedMove } from "./compose";
import { ALERT_SITE, detectMoves, postText, type Move } from "./moves";
import { postToX, xPostingEnabled } from "./x";

/** Enough rows for ~2 months of daily prints and the previous Buffett print. */
const WINDOW_ROWS = 60;
/** Older moves stay in the feed but never go to X. */
const POST_MAX_AGE_DAYS = 3;
const POSTS_PER_RUN = 3;

type ReceiptSeries = Partial<Record<ReceiptSlug, SeriesPoint[]>>;

interface AlertRow {
  id: string;
  slug: string;
  moved_on: string;
  line: string;
}

function toRow(move: Move) {
  return {
    id: move.id,
    slug: move.slug,
    metric_type: move.metric,
    kind: move.kind,
    moved_on: move.day,
    value: move.value,
    previous_value: move.previous,
    change: move.change,
    line: move.line,
  };
}

function toFeed(row: AlertRow): FeedMove {
  return {
    id: row.id,
    slug: row.slug as ReceiptSlug,
    day: String(row.moved_on).slice(0, 10),
    line: row.line,
    url: `${ALERT_SITE}/?m=${row.slug}`,
  };
}

async function storedSeries(): Promise<ReceiptSeries> {
  const client = getServiceClient();
  const entries = await Promise.all(
    RECEIPTS.map(async (receipt) => {
      const { data, error } = await client
        .from("metrics")
        .select("recorded_at,value")
        .eq("metric_type", receipt.metric)
        .order("recorded_at", { ascending: false })
        .limit(WINDOW_ROWS);
      if (error) throw new Error(`metrics read ${receipt.metric}: ${error.message}`);
      const rows = (data ?? []).map((row) => ({
        recorded_at: String(row.recorded_at),
        value: Number(row.value),
      }));
      return [receipt.slug, normalizeSeries(rows)] as const;
    })
  );
  return Object.fromEntries(entries);
}

/** Moves from the committed historical seed, newest first. */
export async function seedMoves(limit = 12): Promise<Move[]> {
  const entries = await Promise.all(
    RECEIPTS.map(async (receipt) => {
      const points = await loadHistoricalSeed(receipt.metric);
      return [receipt.slug, normalizeSeries(points)] as const;
    })
  );
  return detectMoves(Object.fromEntries(entries)).slice(0, limit);
}

export interface AlertRunResult {
  detected: number;
  stored: boolean;
  xEnabled: boolean;
  posted: string[];
  error?: string;
}

/**
 * Detect moves over the stored window and insert new ones. Existing ids are left
 * alone, so the first run backfills recent history and later runs only add.
 * Posts to X only when X_POSTING_ENABLED is on, and only fresh unposted moves.
 */
export async function recordMoves(now = new Date()): Promise<AlertRunResult> {
  const result: AlertRunResult = {
    detected: 0,
    stored: false,
    xEnabled: xPostingEnabled(),
    posted: [],
  };
  try {
    const moves = detectMoves(await storedSeries());
    result.detected = moves.length;
    const client = getServiceClient();
    if (moves.length > 0) {
      const { error } = await client
        .from("alerts")
        .upsert(moves.map(toRow), { onConflict: "id", ignoreDuplicates: true });
      if (error) throw new Error(`alerts upsert: ${error.message}`);
    }
    result.stored = true;

    if (!result.xEnabled) return result;

    const cutoff = new Date(now);
    cutoff.setUTCDate(cutoff.getUTCDate() - POST_MAX_AGE_DAYS);
    const { data, error } = await client
      .from("alerts")
      .select("id,slug,moved_on,line")
      .is("posted_at", null)
      .gte("moved_on", cutoff.toISOString().slice(0, 10))
      .order("moved_on", { ascending: false })
      .limit(POSTS_PER_RUN);
    if (error) throw new Error(`alerts unposted read: ${error.message}`);

    for (const row of (data ?? []) as AlertRow[]) {
      const sent = await postToX(postText(toFeed(row)));
      if (!sent.ok) {
        result.error = sent.error;
        break;
      }
      await client
        .from("alerts")
        .update({ posted_at: new Date().toISOString(), x_post_id: sent.id })
        .eq("id", row.id);
      result.posted.push(row.id);
    }
  } catch (error) {
    result.error = error instanceof Error ? error.message : "alerts failed";
  }
  return result;
}

/** Stored alerts for the public feed; falls back to seed moves when none are stored. */
export async function readFeed(
  limit = 30
): Promise<{ moves: FeedMove[]; source: "alerts" | "seed" }> {
  try {
    const { data, error } = await getAnonClient()
      .from("alerts")
      .select("id,slug,moved_on,line")
      .order("moved_on", { ascending: false })
      .order("id", { ascending: true })
      .limit(limit);
    if (!error && data && data.length > 0) {
      return { moves: (data as AlertRow[]).map(toFeed), source: "alerts" };
    }
  } catch {
    // Supabase not configured: fall through to the seed.
  }
  return { moves: await seedMoves(), source: "seed" };
}
