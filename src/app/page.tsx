import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import { Board } from "@/components/Board";
import { loadBoardSeed } from "@/lib/seed/board-seed";
import { mergeSeries } from "@/lib/series";
import { buffettWord, displayNumber, getReading } from "@/lib/seo/readings";
import { datasetLd, graph, organizationLd, websiteLd } from "@/lib/seo/schema";
import { formatDay, METRIC_PAGES, pageBySlug, SITE_URL } from "@/lib/seo/site";
import { parseSlug, receiptBySlug } from "@/lib/verdict";

export async function generateMetadata(): Promise<Metadata> {
  const [h, reading] = await Promise.all([headers(), getReading("buffett_indicator")]);
  const slug = parseSlug(h.get("x-buffetr-m"));
  const now = reading.latest;
  const number = displayNumber("buffett_indicator", now?.value);
  const word = buffettWord(reading);
  const title = now
    ? `Buffett Indicator Today: ${number}${word ? ` (${word})` : ""} · Buffetr`
    : "Buffett Indicator Today · Buffetr";
  const description = now
    ? `Live Buffett Indicator: US stock market cap to GDP is ${number} as of ${formatDay(now.date)}.${word ? ` ${word}.` : ""} Next to BTC, houses, debt, gold, fear, the yield curve and mortgage rates.`
    : "Live Buffett Indicator: US stock market cap to GDP, next to BTC, houses, debt, gold, fear, the yield curve and mortgage rates.";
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
  const [seed, headerList, reading] = await Promise.all([
    loadBoardSeed(),
    headers(),
    getReading("buffett_indicator"),
  ]);
  const initialSlug = parseSlug(headerList.get("x-buffetr-m"));
  const now = reading.latest;
  const initialSeries = now
    ? { ...seed, buffett_indicator: mergeSeries(seed.buffett_indicator ?? [], [now]) }
    : seed;
  const buffettPage = pageBySlug("buffett");
  const word = buffettWord(reading);

  const footer = (
    <footer className="flex shrink-0 flex-wrap items-center justify-between gap-x-3 gap-y-0.5 border-t border-[var(--wr-border)] px-3 py-1 font-mono text-[9px] leading-tight text-[var(--wr-dim)] sm:gap-x-4 sm:px-6 sm:py-1.5 sm:text-[10px] short:flex-nowrap short:gap-x-2 short:px-4 short:py-0.5 short:text-[8.5px]">
      <p className="truncate">
        <Link href={buffettPage.path} className="hover:text-[var(--wr-fg)]">
          Buffett Indicator
        </Link>{" "}
        {displayNumber("buffett_indicator", now?.value)} on{" "}
        <time dateTime={now?.date}>{formatDay(now?.date ?? null)}</time>
        {word ? `. ${word}.` : "."}
      </p>
      <nav aria-label="Receipts" className="min-w-0 shrink-0">
        <ul className="flex flex-wrap gap-x-2.5 sm:gap-x-3 short:flex-nowrap short:gap-x-2">
          {METRIC_PAGES.slice(1).map((page) => (
            <li key={page.slug}>
              <Link href={page.path} className="hover:text-[var(--wr-fg)]">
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
