import { NextResponse } from "next/server";
import { composeRssFeed } from "@/lib/alerts";
import { readFeed } from "@/lib/alerts/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Big moves stored by the daily cron; seed-derived moves until the table has rows. */
export async function GET() {
  const { moves, source } = await readFeed();
  return new NextResponse(composeRssFeed(moves), {
    status: 200,
    headers: {
      "Content-Type": "application/rss+xml; charset=utf-8",
      "Cache-Control": "public, s-maxage=900, stale-while-revalidate=3600",
      "X-Buffetr-Alerts": source,
    },
  });
}
