import type { ReceiptSlug } from "@/lib/verdict";

/** One or two sticker lines: what it is, and why it is on the board. */
export const METRIC_NOTES: Record<ReceiptSlug, string> = {
  buffett:
    "US stock market cap divided by US GDP (%). <75 cheap, 75–100 fine, 100–140 hot, 140+ cooked.",
  btc: "Bitcoin spot price (USD).",
  houses: "Case-Shiller US National Home Price Index (Jan 2000 = 100).",
  debt: "Total US federal public debt (USD).",
  gold: "COMEX gold futures price (USD/oz).",
  fear: "Crypto Fear & Greed Index (0–100; 30-day average on chart).",
  yield:
    "10-year minus 2-year US Treasury yield spread (pp). Below 0 is inverted.",
  rates: "US 30-year fixed mortgage rate average (Freddie Mac).",
  datacenter:
    "US private data center construction spending, seasonally adjusted annual rate (USD, Census Bureau).",
  anthropic:
    "Anthropic, PBC closing share price on Nasdaq (ticker ANT, USD). IPO Nov 19, 2026.",
  wages:
    "Total US worker wages & salaries (nominal USD, BEA NIPA: FRED A034RC1A027NBEA annual 1929–1946 + WASCUR quarterly SAAR 1947–present).",
  "wages-gdp":
    "Total US worker wages divided by nominal US GDP (%). Matched BEA NIPA pairs: A034RC1A027NBEA / GDPA (1929–1946) and WASCUR / GDP (1947–present).",
};
