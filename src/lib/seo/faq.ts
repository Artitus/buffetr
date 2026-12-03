import { buffettWord, displayNumber, type Reading } from "@/lib/seo/readings";
import { formatDay, type FaqEntry } from "@/lib/seo/site";

export function buffettFaq(reading: Reading): FaqEntry[] {
  const now = reading.latest;
  const word = buffettWord(reading);
  const high = reading.high;
  return [
    {
      q: "What is the Buffett Indicator today?",
      a: now
        ? `${displayNumber("buffett_indicator", now.value)} as of ${formatDay(now.date)} (${word}).`
        : "No reading available.",
    },
    {
      q: "What is the Buffett Indicator?",
      a: "Total US stock market capitalization divided by US GDP, expressed as a percentage.",
    },
    {
      q: "What is a good Buffett Indicator?",
      a: "Under 75%: Cheap. 75–100%: Fine. 100–140%: Hot. Over 140%: Cooked.",
    },
    {
      q: "What is the all-time high?",
      a: high
        ? `All-time high: ${displayNumber("buffett_indicator", high.value)} on ${formatDay(high.date)}.`
        : "Historical data unavailable.",
    },
    {
      q: "Why is the ratio higher than historical averages?",
      a: "US companies earn a larger share of revenue abroad, profit margins have expanded, interest rates stayed low for over a decade, and mega-cap companies make up a larger share of the index.",
    },
    {
      q: "Is it a timing tool?",
      a: "No. Valuation ratios can stay elevated for years; the indicator measures market value relative to GDP, not short-term timing.",
    },
    {
      q: "How is it computed and how often does it update?",
      a: "Federal Reserve Z.1 market value of US corporate equities divided by US GDP (quarterly). Because Z.1 releases with roughly a 10-week lag, interim values are extrapolated daily using the S&P 500.",
    },
  ];
}
