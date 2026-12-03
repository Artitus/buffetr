import { track } from "@vercel/analytics/server";
import { NextResponse } from "next/server";
import { composeRssFeed } from "@/lib/alerts";
import { readFeed } from "@/lib/alerts/store";
import { ANALYTICS_EVENTS, rssHitProps } from "@/lib/analytics-events";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Big moves stored by the daily cron; seed-derived moves until the table has rows. */
export async function GET(request: Request) {
  const { moves, source } = await readFeed();
  await track(
    ANALYTICS_EVENTS.RSS_HIT,
    rssHitProps(source, moves.length),
    { request }
  ).catch(() => {});
  return new NextResponse(composeRssFeed(moves), {
    status: 200,
    headers: {
      "Content-Type": "application/rss+xml; charset=utf-8",
      "Cache-Control": "public, s-maxage=900, stale-while-revalidate=3600",
      "X-Buffetr-Alerts": source,
    },
  });
}
