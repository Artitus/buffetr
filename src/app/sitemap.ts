import type { MetadataRoute } from "next";
import { getReading } from "@/lib/seo/readings";
import { absolute, METRIC_PAGES } from "@/lib/seo/site";

export const revalidate = 3600;

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const readings = await Promise.all(METRIC_PAGES.map((page) => getReading(page.metric)));
  const day = (i: number) => readings[i].latest?.date;
  const newest = readings
    .map((r) => r.latest?.date)
    .filter((d): d is string => Boolean(d))
    .sort()
    .at(-1);

  return [
    {
      url: absolute("/"),
      lastModified: newest,
      changeFrequency: "daily",
      priority: 1,
    },
    ...METRIC_PAGES.map((page, i) => ({
      url: absolute(page.path),
      lastModified: day(i),
      changeFrequency: "daily" as const,
      priority: page.slug === "buffett" ? 0.9 : 0.6,
    })),
  ];
}
