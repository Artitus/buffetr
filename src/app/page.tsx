import type { Metadata } from "next";
import Link from "next/link";
import { Board } from "@/components/Board";
import { loadBoardSeed } from "@/lib/seed/board-seed";
import { mergeSeries } from "@/lib/series";
import { buffettWord, displayNumber, getReading } from "@/lib/seo/readings";
import { datasetLd, graph, organizationLd, websiteLd } from "@/lib/seo/schema";
import { formatDay, METRIC_PAGES, pageBySlug, SITE_URL } from "@/lib/seo/site";
import { receiptBySlug } from "@/lib/verdict";

export const revalidate = 3600;

export async function generateMetadata(): Promise<Metadata> {
  const reading = await getReading("buffett_indicator");
  const slug = "buffett";
  const now = reading.latest;
  const number = displayNumber("buffett_indicator", now?.value);
  const word = buffettWord(reading);
  const title = now
    ? `Buffett Indicator Today: ${number}${word ? ` (${word})` : ""} · Buffetr`
    : "Buffett Indicator Today · Buffetr";
  const description = now
    ? `US stock market cap to GDP: ${number} as of ${formatDay(now.date)}${word ? ` (${word})` : ""}. Overlaid with Bitcoin, US home prices, federal debt, gold, Crypto Fear & Greed, 10Y-2Y yield curve, 30-year mortgage rates, US data center construction spending, Anthropic stock (ANT), total US worker wages, and US wages-to-GDP since 1929.`
    : "US stock market cap to GDP overlaid with Bitcoin, US home prices, federal debt, gold, Crypto Fear & Greed, 10Y-2Y yield curve, 30-year mortgage rates, US data center construction spending, Anthropic stock (ANT), total US worker wages, and US wages-to-GDP since 1929.";
  const image = `/og?m=${slug}`;
  const alt = `${receiptBySlug(slug).name} on Buffetr`;
  const url = `${SITE_URL}/`;
  return {
    title: { absolute: title },
    description,
    alternates: { canonical: url, languages: { en: url, "x-default": url } },
    openGraph: {
      type: "website",
      url,
      siteName: "Buffetr",
      locale: "en_US",
      title,
      description,
      images: [{ url: image, width: 1200, height: 630, alt }],
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
      images: [{ url: image, alt }],
    },
  };
}

export default async function Page() {
  const [seed, reading] = await Promise.all([
    loadBoardSeed(),
    getReading("buffett_indicator"),
  ]);
  const initialSlug = "buffett";
  const now = reading.latest;
  const initialSeries = now
    ? { ...seed, buffett_indicator: mergeSeries(seed.buffett_indicator ?? [], [now]) }
    : seed;
  const buffettPage = pageBySlug("buffett");
  const word = buffettWord(reading);

  const footer = (
    <footer className="flex shrink-0 flex-nowrap items-center justify-between gap-x-3 border-t border-[var(--wr-border)] px-3 py-1 font-mono text-[10px] leading-tight text-[var(--wr-dim)] sm:flex-wrap sm:gap-x-4 sm:gap-y-0.5 sm:px-6 sm:py-1.5 short:flex-nowrap short:gap-x-2 short:px-4 short:py-0.5 short:text-[8.5px]">
      <p className="shrink-0 truncate">
        <Link href={buffettPage.path} className="inline-block py-1 hover:text-[var(--wr-fg)] sm:py-0">
          Buffett Indicator
        </Link>{" "}
        {displayNumber("buffett_indicator", now?.value)} on{" "}
        <time dateTime={now?.date}>{formatDay(now?.date ?? null)}</time>
        {word ? `. ${word}.` : "."}
      </p>
      <nav aria-label="Metrics" className="min-w-0 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        <ul className="flex flex-nowrap gap-x-3 whitespace-nowrap sm:flex-wrap short:flex-nowrap short:gap-x-2">
          {METRIC_PAGES.slice(1).map((page) => (
            <li key={page.slug}>
              <Link
                href={page.path}
                className="inline-block touch-manipulation py-1 hover:text-[var(--wr-fg)] sm:py-0"
              >
                {page.name}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
    </footer>
  );

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: graph(websiteLd(), organizationLd(), datasetLd(buffettPage, reading)),
        }}
      />
      <Board initialSeries={initialSeries} initialSlug={initialSlug} footer={footer} />
    </>
  );
}
