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
        ? `${displayNumber("buffett_indicator", now.value)} as of ${formatDay(now.date)}. ${word}.`
        : "No reading right now. Check the board.",
    },
    {
      q: "What is the Buffett Indicator?",
      a: "The total value of US stocks divided by US GDP, as a percent. It's also called market cap to GDP.",
    },
    {
      q: "What is a good Buffett Indicator?",
      a: "Under 75% is cheap. 75 to 100% is fine. 100 to 140% is hot. Over 140% is cooked.",
    },
    {
      q: "Has it ever been this high?",
      a: high
        ? `Record print: ${displayNumber("buffett_indicator", high.value)} on ${formatDay(high.date)}.`
        : "No history loaded right now.",
    },
    {
      q: "Why does it run hotter than it used to?",
      a: "US companies earn more abroad than they did, rates sat near zero for years, and a few giants carry the index. Some of that is structural. Some of it is just hot.",
    },
    {
      q: "Is it a timing tool?",
      a: "No. It read hot for most of the 2010s while stocks kept climbing. It tells you the price, not the day.",
    },
    {
      q: "How is it computed and how often does it update?",
      a: "Fed Z.1 market value of US corporate equities divided by GDP, quarterly. Z.1 lands about ten weeks late, so between prints the number moves daily with the S&P 500.",
    },
  ];
}
