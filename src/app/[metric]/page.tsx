import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PeakComparison } from "@/components/PeakComparison";
import { PageShell } from "@/components/seo/PageShell";
import { Sparkline } from "@/components/seo/Sparkline";
import { buffettFaq } from "@/lib/seo/faq";
import { buffettWord, displayNumber, getReading } from "@/lib/seo/readings";
import { breadcrumbLd, datasetLd, faqLd, graph } from "@/lib/seo/schema";
import { absolute, formatDay, METRIC_PAGES, pageByPath, pageBySlug } from "@/lib/seo/site";
import { verdictFromBuffett } from "@/lib/verdict";

export const revalidate = 3600;
export const dynamicParams = false;

export function generateStaticParams() {
  return METRIC_PAGES.map((page) => ({ metric: page.path.slice(1) }));
}

type Props = { params: Promise<{ metric: string }> };

async function load(params: Props["params"]) {
  const { metric } = await params;
  const page = pageByPath(`/${metric}`);
  if (!page) notFound();
  return { page, reading: await getReading(page.metric) };
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { page, reading } = await load(params);
  const now = reading.latest;
  const number = displayNumber(page.metric, now?.value);
  const lead = now ? `${page.h1}: ${number} as of ${formatDay(now.date)}. ` : "";
  const description = `${lead}${page.description}`.slice(0, 300);
  const url = absolute(page.path);
  const image = `/og?m=${page.slug}`;
  return {
    title: { absolute: `${page.title} · Buffetr` },
    description,
    alternates: { canonical: url, languages: { en: url, "x-default": url } },
    openGraph: {
      type: "article",
      url,
      title: page.title,
      description,
      siteName: "Buffetr",
      locale: "en_US",
      images: [{ url: image, width: 1200, height: 630, alt: `${page.h1}: ${number}` }],
    },
    twitter: {
      card: "summary_large_image",
      title: page.title,
      description,
      images: [{ url: image, alt: `${page.h1}: ${number}` }],
    },
  };
}

export default async function MetricPage({ params }: Props) {
  const { page, reading } = await load(params);
  const isBuffett = page.slug === "buffett";
  const now = reading.latest;
  const verdict = isBuffett && now ? verdictFromBuffett(now.value) : null;
  const color = verdict?.color ?? "#d5dde8";
  const faq = isBuffett ? buffettFaq(reading) : [];
  const buffett = isBuffett ? reading : await getReading("buffett_indicator");
  const buffettPage = pageBySlug("buffett");
  const span =
    reading.first && now
      ? `${reading.first.date.slice(0, 4)} to ${now.date.slice(0, 4)}`
      : "";

  const stats: Array<[string, string, string]> = [
    ["Now", displayNumber(page.metric, now?.value), formatDay(now?.date ?? null)],
    ["1Y ago", displayNumber(page.metric, reading.yearAgo?.value), formatDay(reading.yearAgo?.date ?? null)],
    ["Record high", displayNumber(page.metric, reading.high?.value), formatDay(reading.high?.date ?? null)],
    ["Record low", displayNumber(page.metric, reading.low?.value), formatDay(reading.low?.date ?? null)],
  ];

  const ld = graph(
    datasetLd(page, reading),
    breadcrumbLd(page),
    ...(faq.length ? [faqLd(faq)] : [])
  );

  return (
    <PageShell current={page.slug}>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: ld }} />
      <article>
        <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">{page.h1}</h1>

        <p className="mt-6 flex flex-wrap items-baseline gap-x-4 gap-y-1">
          {verdict ? (
            <span className="text-5xl font-bold leading-none sm:text-6xl" style={{ color }}>
              {verdict.word}
            </span>
          ) : null}
          <span className="font-mono text-4xl font-medium tabular-nums sm:text-5xl">
            {displayNumber(page.metric, now?.value)}
          </span>
          <span className="font-mono text-sm text-[var(--wr-muted)]">
            as of <time dateTime={now?.date}>{formatDay(now?.date ?? null)}</time>
          </span>
        </p>

        <div className="mt-6 space-y-3 text-base leading-relaxed text-[var(--wr-fg)]">
          {page.lines.map((line) => (
            <p key={line}>{line}</p>
          ))}
        </div>

        {isBuffett && reading.peaks ? (
          <section className="mt-8" aria-labelledby="peaks">
            <h2 id="peaks" className="sr-only">Historical peak comparison</h2>
            <PeakComparison
              peaks={reading.peaks}
              accentColor={color}
              verdictWord={verdict?.word ?? null}
              variant="page"
            />
          </section>
        ) : null}

        <section className="mt-8" aria-labelledby="history">
          <h2 id="history" className="font-mono text-xs uppercase tracking-[0.14em] text-[var(--wr-muted)]">
            {span ? `History, ${span}` : "History"}
          </h2>
          <div className="mt-3">
            <Sparkline
              points={reading.spark}
              color={color}
              bands={isBuffett ? [75, 100, 140] : undefined}
              label={`${page.h1}, ${span}. Low ${displayNumber(page.metric, reading.low?.value)}, high ${displayNumber(page.metric, reading.high?.value)}, now ${displayNumber(page.metric, now?.value)}.`}
            />
          </div>
          <dl className="mt-4 grid grid-cols-2 gap-px bg-[var(--wr-border)] font-mono text-sm sm:grid-cols-4">
            {stats.map(([label, value, date]) => (
              <div key={label} className="bg-[var(--wr-bg)] px-3 py-2">
                <dt className="text-[10px] uppercase tracking-[0.14em] text-[var(--wr-dim)]">{label}</dt>
                <dd className="tabular-nums">{value}</dd>
                <dd className="text-[11px] text-[var(--wr-dim)]">{date}</dd>
              </div>
            ))}
          </dl>
          <p className="mt-4 font-mono text-sm">
            <Link href={page.slug === "buffett" ? "/" : `/?m=${page.slug}`} className="underline decoration-[var(--wr-dim)] underline-offset-4 hover:decoration-[var(--wr-fg)]">
              Open on board →
            </Link>
          </p>
        </section>

        {reading.turningPoints && reading.turningPoints.length > 0 ? (
          <section className="mt-10" aria-labelledby="turning-points">
            <h2 id="turning-points" className="text-xl font-semibold">
              Historical turning points
            </h2>
            <table className="mt-3 w-full font-mono text-sm">
              <tbody>
                {reading.turningPoints.map((pt) => (
                  <tr key={pt.id} className="border-b border-[var(--wr-border)]">
                    <td className="py-2 pr-3 whitespace-nowrap text-[var(--wr-muted)]">
                      {pt.monthLabel}
                    </td>
                    <td className="py-2 pr-3 whitespace-nowrap font-semibold tabular-nums">
                      {pt.formattedValue}
                    </td>
                    <td className="py-2 text-xs text-[var(--wr-muted)] sm:text-sm">
                      {pt.note}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        ) : null}

        {isBuffett ? (
          <section className="mt-10" aria-labelledby="bands">
            <h2 id="bands" className="text-xl font-semibold">Bands</h2>
            <table className="mt-3 w-full font-mono text-sm">
              <tbody>
                {[
                  ["< 75%", "Cheap", "#34d399"],
                  ["75–100%", "Fine", "#d5dde8"],
                  ["100–140%", "Hot", "#fbbf24"],
                  ["> 140%", "Cooked", "#fb4d5a"],
                ].map(([range, word, c]) => (
                  <tr key={word} className="border-b border-[var(--wr-border)]">
                    <td className="py-2 tabular-nums">{range}</td>
                    <td className="py-2 font-semibold" style={{ color: c }}>{word}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        ) : (
          <section className="mt-10" aria-labelledby="buffett-now">
            <h2 id="buffett-now" className="text-xl font-semibold">Buffett Indicator today</h2>
            <p className="mt-2">
              US market cap to GDP is{" "}
              <strong>{displayNumber("buffett_indicator", buffett.latest?.value)}</strong>
              {buffettWord(buffett) ? `. ${buffettWord(buffett)}.` : "."}{" "}
              <Link href={buffettPage.path} className="underline decoration-[var(--wr-dim)] underline-offset-4 hover:decoration-[var(--wr-fg)]">
                Buffett Indicator details
              </Link>
            </p>
          </section>
        )}

        {faq.length ? (
          <section className="mt-10" aria-labelledby="faq">
            <h2 id="faq" className="text-xl font-semibold">FAQ</h2>
            <div className="mt-3 divide-y divide-[var(--wr-border)]">
              {faq.map((entry) => (
                <div key={entry.q} className="py-3">
                  <h3 className="font-semibold">{entry.q}</h3>
                  <p className="mt-1 text-[var(--wr-muted)]">{entry.a}</p>
                </div>
              ))}
            </div>
          </section>
        ) : null}

        <section className="mt-10" aria-labelledby="sources">
          <h2 id="sources" className="font-mono text-xs uppercase tracking-[0.14em] text-[var(--wr-muted)]">
            Sources
          </h2>
          <ul className="mt-2 space-y-1 font-mono text-sm">
            {page.source.map((s) => (
              <li key={s.url}>
                <a href={s.url} rel="noopener" className="text-[var(--wr-muted)] hover:text-[var(--wr-fg)]">
                  {s.label}
                </a>
              </li>
            ))}
          </ul>
        </section>
      </article>
    </PageShell>
  );
}
