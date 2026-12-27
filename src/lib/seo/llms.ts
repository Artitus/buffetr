import { buffettFaq } from "@/lib/seo/faq";
import { buffettWord, displayNumber, getReading, type Reading } from "@/lib/seo/readings";
import { absolute, formatDay, METRIC_PAGES, SITE_URL, type MetricPage } from "@/lib/seo/site";

async function readAll(): Promise<Array<[MetricPage, Reading]>> {
  const readings = await Promise.all(METRIC_PAGES.map((p) => getReading(p.metric)));
  return METRIC_PAGES.map((p, i) => [p, readings[i]]);
}

function nowLine(page: MetricPage, r: Reading): string {
  if (!r.latest) return "no reading right now";
  const word = page.slug === "buffett" ? buffettWord(r) : null;
  return `${displayNumber(page.metric, r.latest.value)} as of ${r.latest.date}${word ? ` (${word})` : ""}`;
}

function intro(buffett: Reading): string[] {
  return [
    "# Buffetr",
    "",
    `> Live Buffett Indicator (US stock market cap divided by US GDP) with overlays for Bitcoin, Case-Shiller US home prices, US federal debt, gold, Crypto Fear & Greed, 10Y-2Y Treasury spread, 30-year mortgage rate, US data center construction spending, Anthropic stock (ANT), total US worker wages, and US wages-to-GDP since 1929. Current reading: ${nowLine(METRIC_PAGES[0], buffett)}.`,
    "",
    "Bands: <75% CHEAP, 75-100% FINE, 100-140% HOT, >140% COOKED. Updated daily.",
  ];
}

export async function llmsTxt(): Promise<string> {
  const all = await readAll();
  const lines = [
    ...intro(all[0][1]),
    "",
    "## Board",
    "",
    `- [Buffetr](${SITE_URL}/): live chart. Append ?m=<slug> to focus a series (${METRIC_PAGES.map((p) => p.slug).join(", ")}).`,
    "",
    "## Metrics",
    "",
    ...all.map(
      ([p, r]) => `- [${p.h1}](${absolute(p.path)}): ${nowLine(p, r)}. ${p.lines[0]}`
    ),
    "",
    "## Data",
    "",
    ...METRIC_PAGES.map(
      (p) => `- [${p.h1} JSON](${SITE_URL}/api/metrics/${p.metric}?history=all): full history, {date, value} rows.`
    ),
    "",
    "## Optional",
    "",
    `- [llms-full.txt](${SITE_URL}/llms-full.txt): full metric summaries, stats, and FAQ.`,
    "",
  ];
  return lines.join("\n");
}

export async function llmsFullTxt(): Promise<string> {
  const all = await readAll();
  const out = [...intro(all[0][1]), ""];
  for (const [p, r] of all) {
    out.push(`## ${p.h1}`, "", `URL: ${absolute(p.path)}`, `Board: ${SITE_URL}/?m=${p.slug}`, `Unit: ${p.unit}`, "");
    out.push(`Now: ${nowLine(p, r)}`);
    if (r.yearAgo) out.push(`1Y ago: ${displayNumber(p.metric, r.yearAgo.value)} (${r.yearAgo.date})`);
    if (r.high) out.push(`Record high: ${displayNumber(p.metric, r.high.value)} (${r.high.date})`);
    if (r.low) out.push(`Record low: ${displayNumber(p.metric, r.low.value)} (${r.low.date})`);
    if (r.first && r.latest) out.push(`History: ${r.first.date} to ${r.latest.date}`);
    out.push("", ...p.lines, "");
    out.push(`Sources: ${p.source.map((s) => `${s.label} <${s.url}>`).join("; ")}`, "");
    if (p.slug === "buffett") {
      out.push("### FAQ", "");
      for (const e of buffettFaq(r)) out.push(`Q: ${e.q}`, `A: ${e.a}`, "");
    }
  }
  out.push(`Updated: ${formatDay(all[0][1].latest?.date ?? null)}`, "");
  return out.join("\n");
}
