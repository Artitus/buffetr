/**
 * Anthropic, PBC (Nasdaq: ANT) daily closing share price (USD).
 * Anthropic completed its Nasdaq IPO on November 19, 2026 at $83/share.
 * Uses the same keyless Yahoo Finance chart endpoint as COMEX gold futures.
 */

export const ANTHROPIC_YAHOO_URL =
  "https://query1.finance.yahoo.com/v8/finance/chart/ANT?period1=1794000000&period2=2000000000&interval=1d";

interface YahooChartPayload {
  chart?: {
    result?: Array<{
      timestamp?: number[];
      indicators?: { quote?: Array<{ close?: Array<number | null> }> };
    }>;
  };
}

export function parseAnthropicChart(
  data: YahooChartPayload
): Array<{ date: string; value: number }> {
  const result = data.chart?.result?.[0];
  const timestamps = result?.timestamp ?? [];
  const closes = result?.indicators?.quote?.[0]?.close ?? [];
  const byDate = new Map<string, number>();

  for (let i = 0; i < timestamps.length; i++) {
    const ts = timestamps[i];
    const value = closes[i];
    if (
      typeof ts !== "number" ||
      !Number.isFinite(ts) ||
      typeof value !== "number" ||
      !Number.isFinite(value) ||
      value <= 0
    ) {
      continue;
    }
    const day = new Date(ts * 1000).toISOString().slice(0, 10);
    byDate.set(day, Math.round(value * 100) / 100);
  }

  return [...byDate.entries()]
    .map(([date, value]) => ({ date, value }))
    .sort((a, b) => a.date.localeCompare(b.date));
}

export async function fetchAnthropicStock(options?: {
  timeoutMs?: number;
  noCache?: boolean;
}): Promise<Array<{ date: string; value: number }>> {
  try {
    const fetchInit: RequestInit & { next?: { revalidate: number } } = {
      headers: {
        Accept: "application/json",
        "User-Agent": "buffetr/1.0",
      },
      signal: AbortSignal.timeout(options?.timeoutMs ?? 12_000),
    };
    if (options?.noCache) {
      fetchInit.cache = "no-store";
    } else {
      fetchInit.next = { revalidate: 3600 };
    }

    const response = await fetch(ANTHROPIC_YAHOO_URL, fetchInit);
    if (!response.ok) {
      throw new Error(`Anthropic ANT history error: ${response.status}`);
    }
    const data = (await response.json()) as YahooChartPayload;
    return parseAnthropicChart(data);
  } catch (error) {
    console.error("Error fetching Anthropic stock history:", error);
    return [];
  }
}
