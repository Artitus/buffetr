/**
 * Precious Metals Spot Client
 * Fallback chain:
 *   1. goldapi.io (when GOLD_API_KEY is configured)
 *   2. api.gold-api.com (free keyless XAU/XAG spot in USD/oz)
 *   3. Yahoo Finance COMEX futures (GC=F gold, SI=F silver)
 */

const GOLD_API_IO_BASE = "https://www.goldapi.io/api";
const GOLD_API_COM_BASE = "https://api.gold-api.com/price";
const YAHOO_CHART_BASE = "https://query1.finance.yahoo.com/v8/finance/chart";

const DEFAULT_TIMEOUT_MS = 8_000;

export interface MetalsSpot {
  gold: number;
  silver: number;
  timestamp: Date;
  source: "goldapi_io" | "gold_api_com" | "yahoo_futures";
}

function isValidPrice(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value > 0;
}

/** Paid/keyed Gold-API.io when GOLD_API_KEY is set. */
export async function fetchGoldApi(
  timeoutMs: number = DEFAULT_TIMEOUT_MS
): Promise<MetalsSpot | null> {
  const apiKey = process.env.GOLD_API_KEY?.trim();
  if (!apiKey) return null;

  try {
    const [goldResponse, silverResponse] = await Promise.all([
      fetch(`${GOLD_API_IO_BASE}/XAU/USD`, {
        headers: { "x-access-token": apiKey },
        next: { revalidate: 300 },
        signal: AbortSignal.timeout(timeoutMs),
      }),
      fetch(`${GOLD_API_IO_BASE}/XAG/USD`, {
        headers: { "x-access-token": apiKey },
        next: { revalidate: 300 },
        signal: AbortSignal.timeout(timeoutMs),
      }),
    ]);

    if (!goldResponse.ok || !silverResponse.ok) {
      throw new Error(
        `Gold-API.io error: XAU=${goldResponse.status} XAG=${silverResponse.status}`
      );
    }

    const [goldData, silverData] = (await Promise.all([
      goldResponse.json(),
      silverResponse.json(),
    ])) as [{ price?: unknown; timestamp?: unknown }, { price?: unknown }];

    if (!isValidPrice(goldData.price) || !isValidPrice(silverData.price)) {
      throw new Error("Gold-API.io returned invalid prices");
    }

    const ts =
      typeof goldData.timestamp === "number" && Number.isFinite(goldData.timestamp)
        ? new Date(goldData.timestamp * 1000)
        : new Date();

    return {
      gold: goldData.price,
      silver: silverData.price,
      timestamp: ts,
      source: "goldapi_io",
    };
  } catch (error) {
    console.error("Error fetching from Gold-API.io:", error);
    return null;
  }
}

/** Free keyless XAU/XAG USD spot from api.gold-api.com. */
export async function fetchGoldApiCom(
  timeoutMs: number = DEFAULT_TIMEOUT_MS
): Promise<MetalsSpot | null> {
  try {
    const [goldRes, silverRes] = await Promise.all([
      fetch(`${GOLD_API_COM_BASE}/XAU`, {
        headers: { Accept: "application/json" },
        next: { revalidate: 300 },
        signal: AbortSignal.timeout(timeoutMs),
      }),
      fetch(`${GOLD_API_COM_BASE}/XAG`, {
        headers: { Accept: "application/json" },
        next: { revalidate: 300 },
        signal: AbortSignal.timeout(timeoutMs),
      }),
    ]);

    if (!goldRes.ok || !silverRes.ok) {
      throw new Error(
        `gold-api.com error: XAU=${goldRes.status} XAG=${silverRes.status}`
      );
    }

    const [goldData, silverData] = (await Promise.all([
      goldRes.json(),
      silverRes.json(),
    ])) as [{ price?: unknown; updatedAt?: unknown }, { price?: unknown }];

    if (!isValidPrice(goldData.price) || !isValidPrice(silverData.price)) {
      throw new Error("gold-api.com returned invalid prices");
    }

    const parsed =
      typeof goldData.updatedAt === "string" ? new Date(goldData.updatedAt) : null;
    const timestamp =
      parsed && !Number.isNaN(parsed.getTime()) ? parsed : new Date();

    return {
      gold: goldData.price,
      silver: silverData.price,
      timestamp,
      source: "gold_api_com",
    };
  } catch (error) {
    console.error("Error fetching from gold-api.com:", error);
    return null;
  }
}

async function fetchYahooSymbolPrice(
  symbol: string,
  timeoutMs: number
): Promise<{ price: number; timestamp: Date } | null> {
  const response = await fetch(
    `${YAHOO_CHART_BASE}/${encodeURIComponent(symbol)}?range=5d&interval=1d`,
    {
      headers: {
        Accept: "application/json",
        "User-Agent": "buffetr/1.0",
      },
      next: { revalidate: 300 },
      signal: AbortSignal.timeout(timeoutMs),
    }
  );

  if (!response.ok) {
    throw new Error(`Yahoo ${symbol} error: ${response.status}`);
  }

  const data = (await response.json()) as {
    chart?: {
      result?: Array<{
        meta?: { regularMarketPrice?: unknown; regularMarketTime?: unknown };
      }>;
    };
  };

  const meta = data.chart?.result?.[0]?.meta;
  if (!isValidPrice(meta?.regularMarketPrice)) return null;

  const timestamp =
    typeof meta.regularMarketTime === "number" &&
    Number.isFinite(meta.regularMarketTime)
      ? new Date(meta.regularMarketTime * 1000)
      : new Date();

  return { price: meta.regularMarketPrice, timestamp };
}

/** Keyless COMEX gold (GC=F) and silver (SI=F) futures spot via Yahoo Finance. */
export async function fetchYahooMetalsSpot(
  timeoutMs: number = DEFAULT_TIMEOUT_MS
): Promise<MetalsSpot | null> {
  try {
    const [gold, silver] = await Promise.all([
      fetchYahooSymbolPrice("GC=F", timeoutMs),
      fetchYahooSymbolPrice("SI=F", timeoutMs),
    ]);

    if (!gold || !silver) {
      throw new Error("Yahoo metals returned incomplete spot prices");
    }

    return {
      gold: gold.price,
      silver: silver.price,
      timestamp: gold.timestamp,
      source: "yahoo_futures",
    };
  } catch (error) {
    console.error("Error fetching metals from Yahoo Finance:", error);
    return null;
  }
}

/** Main metals spot fetcher — tries keyed Gold-API.io, then gold-api.com, then Yahoo COMEX futures. */
export async function fetchMetalsPrices(
  timeoutMs: number = DEFAULT_TIMEOUT_MS
): Promise<MetalsSpot | null> {
  const keyed = await fetchGoldApi(timeoutMs);
  if (keyed) return keyed;

  const goldApiCom = await fetchGoldApiCom(timeoutMs);
  if (goldApiCom) return goldApiCom;

  return fetchYahooMetalsSpot(timeoutMs);
}

/** Backwards-compatible alias — api.metals.live TLS is dead, so delegate to the fallback chain. */
export async function fetchMetalsLive(
  timeoutMs: number = DEFAULT_TIMEOUT_MS
): Promise<MetalsSpot | null> {
  return fetchMetalsPrices(timeoutMs);
}

export function getMockMetalsPrices(): {
  gold: number;
  silver: number;
  timestamp: Date;
} {
  return {
    gold: 2650.0,
    silver: 31.5,
    timestamp: new Date(),
  };
}
