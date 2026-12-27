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
    h1: "Buffett Indicator",
    title: "Buffett Indicator: US Market Cap to GDP",
    description:
      "US stock market capitalization divided by US GDP. Current reading, valuation bands, historical range, and methodology.",
    lines: [
      "Total US stock market capitalization divided by US GDP, expressed as a percentage.",
      "Warren Buffett called it \u201Cprobably the best single measure of where valuations stand at any given moment\u201D (Fortune, 2001).",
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
    h1: "Bitcoin Price",
    title: "Bitcoin Price vs. Buffett Indicator",
    description:
      "Historical Bitcoin spot price (USD) since 2009 alongside the Buffett Indicator.",
    lines: ["Bitcoin spot price in US dollars, daily history since 2009."],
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
    h1: "US Home Prices",
    title: "US Home Prices (Case-Shiller) vs. Buffett Indicator",
    description:
      "Case-Shiller US National Home Price Index since 1987 alongside the Buffett Indicator.",
    lines: [
      "S&P CoreLogic Case-Shiller US National Home Price Index (January 2000 = 100).",
    ],
    unit: "index, Jan 2000 = 100",
    source: [{ label: "FRED CSUSHPINSA", url: "https://fred.stlouisfed.org/series/CSUSHPINSA" }],
  },
  {
    slug: "debt",
    metric: "federal_debt",
    path: "/national-debt",
    name: "Debt",
    h1: "US National Debt",
    title: "US National Debt vs. Buffett Indicator",
    description:
      "Total US federal public debt since 1966 alongside the Buffett Indicator.",
    lines: ["Total US federal public debt in dollars, quarterly since 1966."],
    unit: "USD",
    source: [{ label: "FRED GFDEBTN", url: "https://fred.stlouisfed.org/series/GFDEBTN" }],
  },
  {
    slug: "gold",
    metric: "gold",
    path: "/gold-price",
    name: "Gold",
    h1: "Gold Price",
    title: "Gold Price vs. Buffett Indicator",
    description:
      "COMEX gold futures price (USD per troy ounce) since 2000 alongside the Buffett Indicator.",
    lines: ["COMEX gold futures price in US dollars per troy ounce."],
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
    title: "Crypto Fear & Greed Index vs. Buffett Indicator",
    description:
      "Crypto Fear & Greed Index (0–100) since 2018 alongside the Buffett Indicator.",
    lines: [
      "Daily crypto sentiment index from 0 (extreme fear) to 100 (extreme greed).",
    ],
    unit: "index, 0 to 100",
    source: [{ label: "Alternative.me", url: "https://alternative.me/crypto/fear-and-greed-index/" }],
  },
  {
    slug: "yield",
    metric: "yield_curve",
    path: "/yield-curve",
    name: "10Y-2Y",
    h1: "10Y-2Y Treasury Yield Spread",
    title: "10Y-2Y Yield Curve vs. Buffett Indicator",
    description:
      "10-year minus 2-year US Treasury yield spread since 1976 alongside the Buffett Indicator.",
    lines: [
      "10-year minus 2-year US Treasury constant-maturity yield spread, in percentage points. Negative values indicate an inverted curve.",
    ],
    unit: "percentage points",
    source: [{ label: "FRED T10Y2Y", url: "https://fred.stlouisfed.org/series/T10Y2Y" }],
  },
  {
    slug: "rates",
    metric: "mortgage_rate",
    path: "/mortgage-rates",
    name: "Mortgage",
    h1: "30-Year Mortgage Rate",
    title: "30-Year Mortgage Rate vs. Buffett Indicator",
    description:
      "US 30-year fixed mortgage rate average since 1971 alongside the Buffett Indicator.",
    lines: [
      "US weekly average 30-year fixed-rate mortgage (Freddie Mac Primary Mortgage Market Survey).",
    ],
    unit: "percent",
    source: [{ label: "FRED MORTGAGE30US", url: "https://fred.stlouisfed.org/series/MORTGAGE30US" }],
  },
  {
    slug: "datacenter",
    metric: "datacenter_spend",
    path: "/datacenter-spending",
    name: "Data Ctrs",
    h1: "US Data Center Construction Spending",
    title: "US Data Center Construction Spending vs. Buffett Indicator",
    description:
      "US private data center construction spending (annualized rate) since 2014 alongside the Buffett Indicator.",
    lines: [
      "Value of US private data center construction put in place, at a seasonally adjusted annual rate (USD).",
      "Covers data center buildings and fixed power and cooling infrastructure, excluding servers and racks inside.",
    ],
    unit: "USD millions, seasonally adjusted annual rate",
    source: [
      {
        label: "US Census Bureau Construction Spending (C30, privsatime.xlsx)",
        url: "https://www.census.gov/construction/c30/c30index.html",
      },
    ],
  },
  {
    slug: "anthropic",
    metric: "anthropic_stock",
    path: "/anthropic-stock",
    name: "ANT",
    h1: "Anthropic Stock (ANT)",
    title: "Anthropic Stock (ANT) vs. Buffett Indicator",
    description:
      "Anthropic, PBC (Nasdaq: ANT) daily closing share price since its November 19, 2026 IPO alongside the Buffett Indicator.",
    lines: [
      "Daily closing price of Anthropic, PBC Class A common stock (Nasdaq: ANT) in US dollars.",
      "Anthropic priced its IPO at $83.00 per share on November 18, 2026 and began trading on Nasdaq on November 19, 2026.",
    ],
    unit: "USD per share",
    source: [
      {
        label: "Yahoo Finance (ANT)",
        url: "https://finance.yahoo.com/quote/ANT/",
      },
      {
        label: "Anthropic IPO announcement",
        url: "https://www.anthropic.com/news/ipo-close",
      },
    ],
  },
  {
    slug: "wages",
    metric: "us_wages",
    path: "/us-wages",
    name: "Wages",
    h1: "Total US Worker Wages",
    title: "Total US Worker Wages vs. Buffett Indicator",
    description:
      "Total nominal US worker wages and salaries (BEA NIPA) since 1929 alongside the Buffett Indicator.",
    lines: [
      "Total nominal US wages and salaries paid to workers, backfilled to 1929 using official BEA NIPA series on FRED.",
      "Uses A034RC1A027NBEA (annual, billions of nominal USD) for 1929–1946 spliced with WASCUR (quarterly, billions of nominal USD, seasonally adjusted annual rate) from 1947 to present.",
    ],
    unit: "USD billions (annual 1929–1946; quarterly SAAR 1947–present)",
    source: [
      {
        label: "BEA NIPA Wages & Salaries, Quarterly SAAR (FRED WASCUR)",
        url: "https://fred.stlouisfed.org/series/WASCUR",
      },
      {
        label: "BEA NIPA Wages & Salaries, Annual 1929–1946 (FRED A034RC1A027NBEA)",
        url: "https://fred.stlouisfed.org/series/A034RC1A027NBEA",
      },
    ],
  },
  {
    slug: "wages-gdp",
    metric: "wages_to_gdp",
    path: "/wages-to-gdp",
    name: "Wages/GDP",
    h1: "US Wages to GDP",
    title: "US Wages to GDP (%) vs. Buffett Indicator",
    description:
      "Total US worker wages as a percentage of nominal US GDP since 1929, from Great Depression and WWII peaks to today.",
    lines: [
      "Total nominal US worker wages and salaries divided by nominal US GDP, expressed as a percentage.",
      "Numerator and denominator match strictly in nominal USD billions and frequency: A034RC1A027NBEA ÷ GDPA (annual, 1929–1946) spliced with WASCUR ÷ GDP (quarterly SAAR, 1947–present).",
    ],
    unit: "percent of nominal GDP",
    source: [
      {
        label: "BEA NIPA Wages & Salaries, Quarterly SAAR (FRED WASCUR)",
        url: "https://fred.stlouisfed.org/series/WASCUR",
      },
      {
        label: "US Nominal GDP, Quarterly SAAR (FRED GDP)",
        url: "https://fred.stlouisfed.org/series/GDP",
      },
      {
        label: "BEA NIPA Wages & Salaries, Annual (FRED A034RC1A027NBEA)",
        url: "https://fred.stlouisfed.org/series/A034RC1A027NBEA",
      },
      {
        label: "US Nominal GDP, Annual (FRED GDPA)",
        url: "https://fred.stlouisfed.org/series/GDPA",
      },
    ],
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
