import type { MetricType } from "@/lib/supabase";
import type { ReceiptSlug } from "@/lib/verdict";

export const SITE_URL = "https://buffetr.com";
export const SITE_HOST = "buffetr.com";
export const SITE_NAME = "Buffetr";

/** Hosts that 308 to SITE_URL. Preview deployments keep their own URLs. */
export const ALIAS_HOSTS = [
  "www.buffetr.com",
  "buffettr.com",
  "www.buffettr.com",
  "buffetr.vercel.app",
] as const;

export type FaqEntry = { q: string; a: string };

export type MetricPage = {
  slug: ReceiptSlug;
  metric: MetricType;
  path: string;
  /** Short name used on the board and in nav. */
  name: string;
  h1: string;
  title: string;
  description: string;
  /** Sticker lines. Short, in voice. */
  lines: string[];
  unit: string;
  source: { label: string; url: string }[];
};

export const METRIC_PAGES: MetricPage[] = [
  {
    slug: "buffett",
    metric: "buffett_indicator",
    path: "/buffett-indicator",
    name: "Buffett",
    h1: "The Buffett Indicator",
    title: "What Is the Buffett Indicator? Market Cap to GDP, Today",
    description:
      "The Buffett Indicator is US stock market value divided by GDP. Today's reading, the bands, the record, and how it's computed. Short.",
    lines: [
      "All US stock market value divided by US GDP. One number for how big the market got next to the economy under it.",
      "Warren Buffett called it \u201Cprobably the best single measure of where valuations stand at any given moment\u201D (Fortune, 2001).",
      "Under 75 is cheap. 75 to 100 is fine. 100 to 140 is hot. Over 140 is cooked.",
    ],
    unit: "percent of GDP",
    source: [
      { label: "Fed Z.1 equities (FRED NCBEILQ027S)", url: "https://fred.stlouisfed.org/series/NCBEILQ027S" },
      { label: "US GDP (FRED GDP)", url: "https://fred.stlouisfed.org/series/GDP" },
      { label: "S&P 500 (FRED SP500)", url: "https://fred.stlouisfed.org/series/SP500" },
    ],
  },
  {
    slug: "btc",
    metric: "bitcoin",
    path: "/bitcoin",
    name: "BTC",
    h1: "Bitcoin price",
    title: "Bitcoin Price Today, Next to the Buffett Indicator",
    description:
      "Bitcoin in dollars, today and since 2009, on the same board as the Buffett Indicator.",
    lines: [
      "Bitcoin in dollars.",
      "On the board because it's the bet people stack next to the stock market. When Buffett runs cooked, watch whether this runs with it.",
    ],
    unit: "USD",
    source: [
      { label: "Blockchain.com", url: "https://www.blockchain.com/explorer/charts/market-price" },
      { label: "CoinGecko", url: "https://www.coingecko.com/en/coins/bitcoin" },
    ],
  },
  {
    slug: "houses",
    metric: "home_price_index",
    path: "/home-prices",
    name: "Houses",
    h1: "US home prices",
    title: "US Home Prices Today (Case-Shiller), Next to the Buffett Indicator",
    description:
      "The Case-Shiller US national home price index, today and since 1987, on the same board as the Buffett Indicator.",
    lines: [
      "S&P CoreLogic Case-Shiller US National Home Price Index. January 2000 = 100.",
      "On the board because a house is the other pile people call their wealth.",
    ],
    unit: "index, Jan 2000 = 100",
    source: [{ label: "FRED CSUSHPINSA", url: "https://fred.stlouisfed.org/series/CSUSHPINSA" }],
  },
  {
    slug: "debt",
    metric: "federal_debt",
    path: "/national-debt",
    name: "Debt",
    h1: "US national debt",
    title: "US National Debt Today, Next to the Buffett Indicator",
    description:
      "Total US federal debt, today and since 1966, on the same board as the Buffett Indicator.",
    lines: [
      "Total public debt of the United States, in dollars.",
      "On the board because the tab sits under the whole party.",
    ],
    unit: "USD",
    source: [{ label: "FRED GFDEBTN", url: "https://fred.stlouisfed.org/series/GFDEBTN" }],
  },
  {
    slug: "gold",
    metric: "gold",
    path: "/gold-price",
    name: "Gold",
    h1: "Gold price",
    title: "Gold Price Today, Next to the Buffett Indicator",
    description:
      "An ounce of gold in dollars, today and since 2000, on the same board as the Buffett Indicator.",
    lines: [
      "An ounce of gold in dollars.",
      "On the board because it's the old exit when stocks look cooked.",
    ],
    unit: "USD per troy ounce",
    source: [
      { label: "COMEX gold futures (Yahoo Finance GC=F)", url: "https://finance.yahoo.com/quote/GC%3DF/" },
    ],
  },
  {
    slug: "fear",
    metric: "fear_greed",
    path: "/fear-and-greed",
    name: "Fear",
    h1: "Crypto Fear & Greed Index",
    title: "Crypto Fear & Greed Index Today, Next to the Buffett Indicator",
    description:
      "The crypto Fear & Greed Index, 0 to 100, today and since 2018, on the same board as the Buffett Indicator.",
    lines: [
      "Crypto mood, 0 to 100. Low is fear, high is greed.",
      "On the board because the room's scream is its own number.",
    ],
    unit: "index, 0 to 100",
    source: [{ label: "Alternative.me", url: "https://alternative.me/crypto/fear-and-greed-index/" }],
  },
  {
    slug: "yield",
    metric: "yield_curve",
    path: "/yield-curve",
    name: "10Y-2Y",
    h1: "Yield curve: 10-year minus 2-year",
    title: "Yield Curve Today (10Y minus 2Y), Next to the Buffett Indicator",
    description:
      "The 10-year Treasury yield minus the 2-year, today and since 1976, on the same board as the Buffett Indicator.",
    lines: [
      "The 10-year Treasury yield minus the 2-year.",
      "Below zero means inverted, the bond market's recession flinch.",
    ],
    unit: "percentage points",
    source: [{ label: "FRED T10Y2Y", url: "https://fred.stlouisfed.org/series/T10Y2Y" }],
  },
  {
    slug: "rates",
    metric: "mortgage_rate",
    path: "/mortgage-rates",
    name: "Mortgage",
    h1: "30-year mortgage rate",
    title: "30-Year Mortgage Rate Today, Next to the Buffett Indicator",
    description:
      "The average US 30-year fixed mortgage rate, today and since 1971, on the same board as the Buffett Indicator.",
    lines: [
      "Average US 30-year fixed mortgage rate, from Freddie Mac's weekly survey.",
      "On the board because this is what a house costs to borrow.",
    ],
    unit: "percent",
    source: [{ label: "FRED MORTGAGE30US", url: "https://fred.stlouisfed.org/series/MORTGAGE30US" }],
  },
];

export function pageBySlug(slug: ReceiptSlug): MetricPage {
  return METRIC_PAGES.find((p) => p.slug === slug) ?? METRIC_PAGES[0];
}

export function pageByPath(path: string): MetricPage | undefined {
  return METRIC_PAGES.find((p) => p.path === path);
}

export function absolute(path: string): string {
  return path === "/" ? `${SITE_URL}/` : `${SITE_URL}${path}`;
}

export function formatDay(day: string | null): string {
  if (!day) return "—";
  const date = new Date(`${day.slice(0, 10)}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) return day;
  return date.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });
}
