import { ALERT_SITE, postText, type Move } from "./moves";

export type FeedMove = Pick<Move, "id" | "slug" | "day" | "line" | "url">;

function escapeXml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function rssDate(day: string): string {
  return new Date(`${day.slice(0, 10)}T12:00:00Z`).toUTCString();
}

export function composeRssFeed(moves: FeedMove[], now = new Date()): string {
  const items = moves.map(
    (move) => `    <item>
      <title>${escapeXml(move.line)}</title>
      <link>${escapeXml(move.url)}</link>
      <description>${escapeXml(postText(move))}</description>
      <guid isPermaLink="false">buffetr-${escapeXml(move.id)}</guid>
      <pubDate>${rssDate(move.day)}</pubDate>
      <category>${escapeXml(move.slug)}</category>
    </item>`
  );

  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>Buffetr alerts</title>
    <link>${ALERT_SITE}</link>
    <description>Daily and weekly threshold moves across Buffetr indicators.</description>
    <language>en-us</language>
    <atom:link href="${ALERT_SITE}/api/alerts/rss" rel="self" type="application/rss+xml"/>
    <lastBuildDate>${now.toUTCString()}</lastBuildDate>
${items.join("\n")}
  </channel>
</rss>`;
}
