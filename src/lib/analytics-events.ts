import type { ReceiptSlug, VerdictWord } from "./verdict";

export const ANALYTICS_EVENTS = {
  SHARE_TAP: "share_tap",
  RECEIPT_TAP: "receipt_tap",
  SAYING_SHUFFLE: "saying_shuffle",
  RSS_HIT: "rss_hit",
  OG_HIT: "og_hit",
} as const;

export type AnalyticsProps = Record<string, string | number | boolean>;
export type ReceiptTapSource = "receipt" | "legend";

const MAX_PROP_LENGTH = 255;

function clampText(value: string): string {
  const trimmed = value.trim();
  if (trimmed.length <= MAX_PROP_LENGTH) return trimmed;
  return trimmed.slice(0, MAX_PROP_LENGTH);
}

export function shareTapProps(input: {
  metric: ReceiptSlug;
  verdict: VerdictWord | null;
  saying: string;
  sayingIndex: number;
}): AnalyticsProps {
  const props: AnalyticsProps = { metric: input.metric };
  if (input.verdict) props.verdict = input.verdict;
  const saying = clampText(input.saying);
  if (saying.length > 0) props.saying = saying;
  if (Number.isInteger(input.sayingIndex) && input.sayingIndex >= 0) {
    props.saying_index = input.sayingIndex;
  }
  return props;
}

export function receiptTapProps(
  metric: ReceiptSlug,
  source: ReceiptTapSource
): AnalyticsProps {
  return { metric, source };
}

export function sayingShuffleProps(
  band: VerdictWord | null,
  shuffles: number
): AnalyticsProps {
  return {
    verdict: band ?? "COOKED",
    shuffles,
  };
}

export function rssHitProps(
  source: "alerts" | "seed",
  items: number
): AnalyticsProps {
  return { source, items };
}

export function ogHitProps(input: {
  metric: ReceiptSlug;
  verdict: string;
  saying: string | null;
  sayingIndex: number;
  fallback: boolean;
}): AnalyticsProps {
  const props: AnalyticsProps = {
    metric: input.metric,
    verdict: clampText(input.verdict),
    has_saying: Boolean(input.saying && input.saying.trim().length > 0),
    fallback: input.fallback,
  };
  if (input.saying) {
    const saying = clampText(input.saying);
    if (saying.length > 0) props.saying = saying;
  }
  if (
    props.has_saying &&
    Number.isInteger(input.sayingIndex) &&
    input.sayingIndex >= 0
  ) {
    props.saying_index = input.sayingIndex;
  }
  return props;
}
