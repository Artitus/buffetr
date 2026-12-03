import { NextResponse } from "next/server";
import { MOVE_THRESHOLDS, postText } from "@/lib/alerts";
import { readFeed } from "@/lib/alerts/store";
import { xPostingEnabled } from "@/lib/alerts/x";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function verifySecret(request: Request): boolean {
  const authHeader = request.headers.get("authorization");
  const secret = process.env.CRON_SECRET;

  if (process.env.NODE_ENV === "development") {
    return true;
  }

  if (!secret) return false;
  return authHeader === `Bearer ${secret}`;
}

/** Latest moves and the exact X text each would post. Never posts. */
export async function GET(request: Request) {
  if (!verifySecret(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { moves, source } = await readFeed(10);

  return NextResponse.json({
    source,
    xPostingEnabled: xPostingEnabled(),
    thresholds: MOVE_THRESHOLDS,
    moves: moves.map((move) => ({ ...move, post: postText(move) })),
    timestamp: new Date().toISOString(),
  });
}
