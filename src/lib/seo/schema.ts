import type { Reading } from "@/lib/seo/readings";
import { displayNumber } from "@/lib/seo/readings";
import { absolute, SITE_NAME, SITE_URL, type FaqEntry, type MetricPage } from "@/lib/seo/site";

type Json = Record<string, unknown>;

const ORG_ID = `${SITE_URL}/#org`;
const SITE_ID = `${SITE_URL}/#website`;

export function organizationLd(): Json {
  return {
    "@type": "Organization",
    "@id": ORG_ID,
    name: SITE_NAME,
    url: `${SITE_URL}/`,
    logo: `${SITE_URL}/icon/512`,
  };
}

export function websiteLd(): Json {
  return {
    "@type": "WebSite",
    "@id": SITE_ID,
    name: SITE_NAME,
    alternateName: ["Buffett Indicator", "buffetr.com"],
    url: `${SITE_URL}/`,
    inLanguage: "en",
    publisher: { "@id": ORG_ID },
  };
}

export function datasetLd(page: MetricPage, reading: Reading): Json {
  const latest = reading.latest;
  const url = absolute(page.path);
  return {
    "@type": "Dataset",
    "@id": `${url}#dataset`,
    name: page.slug === "buffett" ? "Buffett Indicator (US market cap to GDP)" : page.h1,
    alternateName:
      page.slug === "buffett"
        ? ["Buffett Indicator", "Warren Buffett Indicator", "Market cap to GDP ratio"]
        : undefined,
    description: `${page.description}${
      latest ? ` Latest: ${displayNumber(page.metric, latest.value)} on ${latest.date}.` : ""
    }`,
    url,
    inLanguage: "en",
    isAccessibleForFree: true,
    creator: { "@id": ORG_ID },
    publisher: { "@id": ORG_ID },
    dateModified: latest?.date,
    temporalCoverage:
      reading.first && latest ? `${reading.first.date}/${latest.date}` : undefined,
    spatialCoverage: page.metric === "bitcoin" || page.metric === "fear_greed" || page.metric === "gold"
      ? undefined
      : { "@type": "Place", name: "United States" },
    isBasedOn: page.source.map((s) => s.url),
    variableMeasured: latest
      ? {
          "@type": "PropertyValue",
          name: page.h1,
          value: Number(latest.value.toFixed(4)),
          unitText: page.unit,
          observationDate: latest.date,
        }
      : page.h1,
    distribution: {
      "@type": "DataDownload",
      encodingFormat: "application/json",
      contentUrl: `${SITE_URL}/api/metrics/${page.metric}?history=all`,
    },
  };
}

export function faqLd(entries: FaqEntry[]): Json {
  return {
    "@type": "FAQPage",
    mainEntity: entries.map((e) => ({
      "@type": "Question",
      name: e.q,
      acceptedAnswer: { "@type": "Answer", text: e.a },
    })),
  };
}

export function breadcrumbLd(page: MetricPage): Json {
  return {
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: SITE_NAME, item: `${SITE_URL}/` },
      { "@type": "ListItem", position: 2, name: page.h1, item: absolute(page.path) },
    ],
  };
}

export function graph(...nodes: Json[]): string {
  // `<` escaped so a value can never close the script tag.
  return JSON.stringify({ "@context": "https://schema.org", "@graph": nodes }).replace(
    /</g,
    "\\u003c"
  );
}
