import { track } from "@vercel/analytics/server";
import { ImageResponse } from "next/og";
import { ANALYTICS_EVENTS, ogHitProps } from "@/lib/analytics-events";
import { SAYINGS } from "@/lib/sayings";
import { SITE_HOST } from "@/lib/seo/site";
import type { MetricType } from "@/lib/supabase";
import {
  parseSlug,
  receiptBySlug,
  stickerNumber,
  verdictFromBuffett,
  type VerdictWord,
} from "@/lib/verdict";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const WIDTH = 1200;
const HEIGHT = 630;
/** A normal Buffett read is about 7s. Past 10s, return the static card. */
const BUDGET_MS = 10_000;

const STATIC_FALLBACK = {
  word: "COOKED",
  number: "—",
  name: "Buffett",
  color: "#fb4d5a",
};

interface Card {
  word: string;
  number: string;
  name: string;
  color: string;
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const slug = parseSlug(url.searchParams.get("m"));
  const receipt = receiptBySlug(slug);
  const sayingIndex = Number.parseInt(url.searchParams.get("s") ?? "", 10);

  const card = await loadCard(url.origin, receipt.metric, receipt.name);
  const resolved = card ?? STATIC_FALLBACK;
  const saying = sayingFor(resolved.word, sayingIndex);

  await track(
    ANALYTICS_EVENTS.OG_HIT,
    ogHitProps({
      metric: slug,
      verdict: resolved.word,
      saying,
      sayingIndex: saying ? sayingIndex : -1,
      fallback: !card,
    }),
    { request }
  ).catch(() => {});

  return renderCard(resolved, saying, Boolean(card));
}

/** Only lines from the sayings list reach the card, picked by index. */
function sayingFor(word: string, index: number): string | null {
  if (!Number.isInteger(index) || index < 0) return null;
  const pool = SAYINGS[word as VerdictWord];
  return pool?.[index] ?? null;
}

async function loadCard(
  origin: string,
  metric: MetricType,
  name: string
): Promise<Card | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), BUDGET_MS);
  try {
    const [buffett, active] = await Promise.all([
      metric === "buffett_indicator"
        ? Promise.resolve<number | null>(null)
        : latestValue(origin, "buffett_indicator", controller.signal),
      latestValue(origin, metric, controller.signal),
    ]);
    if (controller.signal.aborted) return null;
    const buffettValue = metric === "buffett_indicator" ? active : buffett;
    const number = active == null ? "—" : stickerNumber(metric, active);
    if (buffettValue == null) {
      return { word: "—", number, name, color: "#d5dde8" };
    }
    const verdict = verdictFromBuffett(buffettValue);
    return { word: verdict.word, number, name, color: verdict.color };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function latestValue(
  origin: string,
  type: string,
  signal: AbortSignal
): Promise<number | null> {
  const res = await fetch(`${origin}/api/metrics/${type}?latest=true`, {
    signal,
    cache: "no-store",
  });
  if (!res.ok) return null;
  const json = (await res.json()) as { data?: { value?: unknown } };
  const value = json?.data?.value;
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function renderCard(card: Card, saying: string | null, cache: boolean) {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          background: "#070b10",
        }}
      >
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            justifyContent: "center",
            padding: "0 72px",
            height: 340,
            background: card.color,
            color: "#070b10",
          }}
        >
          <div
            style={{
              display: "flex",
              fontSize: 180,
              fontWeight: 700,
              letterSpacing: -6,
              lineHeight: 0.9,
            }}
          >
            {card.word}
          </div>
        </div>
        <div
          style={{
            display: "flex",
            flex: 1,
            flexDirection: "column",
            justifyContent: "space-between",
            padding: "36px 72px 40px",
          }}
        >
          <div style={{ display: "flex", alignItems: "baseline" }}>
            <div
              style={{
                display: "flex",
                fontSize: 84,
                fontWeight: 500,
                color: "#e8eef6",
                letterSpacing: -2,
                lineHeight: 1,
              }}
            >
              {card.number}
            </div>
            <div
              style={{
                display: "flex",
                marginLeft: 24,
                fontSize: 34,
                color: "#8b9cb3",
                letterSpacing: 1,
              }}
            >
              {card.name}
            </div>
          </div>
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "flex-end",
              fontSize: 28,
            }}
          >
            <div style={{ display: "flex", maxWidth: 820, color: card.color }}>
              {saying ?? ""}
            </div>
            <div style={{ display: "flex", color: "#5a6d82" }}>{SITE_HOST}</div>
          </div>
        </div>
      </div>
    ),
    {
      width: WIDTH,
      height: HEIGHT,
      headers: {
        "Cache-Control": cache
          ? "public, max-age=120, s-maxage=300"
          : "no-store",
      },
    }
  );
}
