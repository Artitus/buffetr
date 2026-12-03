/**
 * Keyless FRED CSV download (same endpoint as the site Download button).
 * Used when FRED_API_KEY is unset so the war room can still light up.
 * https://fred.stlouisfed.org/graph/fredgraph.csv?id=SERIES
 */

const FRED_CSV_BASE = "https://fred.stlouisfed.org/graph/fredgraph.csv";
const DEFAULT_TIMEOUT_MS = 8_000;

export interface FredCsvOptions {
  startDate?: string;
  endDate?: string;
  limit?: number;
  timeoutMs?: number;
  retries?: number;
  noCache?: boolean;
}

function defaultStartDate(): string {
  const d = new Date();
  d.setFullYear(d.getFullYear() - 12);
  return d.toISOString().slice(0, 10);
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** Pure CSV parser for FRED fredgraph.csv output with optional date/limit filtering. */
export function parseFredCsv(
  text: string,
  options?: Pick<FredCsvOptions, "startDate" | "endDate" | "limit">
): Array<{ date: string; value: number }> {
  if (text.trimStart().startsWith("<")) {
    throw new Error("FRED CSV returned HTML");
  }

  const start = options?.startDate;
  const end = options?.endDate;
  const lines = text.trim().split(/\r?\n/).slice(1);
  const points: Array<{ date: string; value: number }> = [];

  for (const line of lines) {
    const [rawDate, raw] = line.split(",");
    if (!rawDate || raw === undefined || raw === "" || raw === ".") continue;
    const date = rawDate.trim();
    if (start && date < start) continue;
    if (end && date > end) continue;
    const value = parseFloat(raw);
    if (!Number.isFinite(value)) continue;
    points.push({ date, value });
  }

  if (options?.limit && points.length > options.limit) {
    return points.slice(-options.limit);
  }

  return points;
}

interface CsvAttempt {
  url: string;
  headers: Record<string, string>;
}

/**
 * Attempt 0 requests the bare series URL (cacheable at Akamai's edge) with
 * minimal headers (no custom/browser UA that triggers Akamai Bot Manager).
 * Retry attempts try the cosd-bounded URL and curl-style headers.
 */
function buildAttempts(
  seriesId: string,
  startDate: string,
  endDate?: string
): CsvAttempt[] {
  const bareParams = new URLSearchParams({ id: seriesId });
  const boundedParams = new URLSearchParams({ id: seriesId, cosd: startDate });
  if (endDate) boundedParams.set("coed", endDate);

  return [
    {
      url: `${FRED_CSV_BASE}?${bareParams}`,
      headers: {
        Accept: "text/csv,text/plain;q=0.9,*/*;q=0.8",
      },
    },
    {
      url: `${FRED_CSV_BASE}?${boundedParams}`,
      headers: {
        "User-Agent": "curl/8.7.1",
        Accept: "*/*",
      },
    },
    {
      url: `${FRED_CSV_BASE}?${bareParams}`,
      headers: {
        "User-Agent": "curl/8.7.1",
        Accept: "*/*",
      },
    },
  ];
}

export async function fetchFredCsvSeries(
  seriesId: string,
  options?: FredCsvOptions
): Promise<Array<{ date: string; value: number }>> {
  const startDate = options?.startDate || defaultStartDate();
  const timeoutMs = options?.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const maxRetries = Math.max(0, options?.retries ?? 0);
  const attempts = buildAttempts(seriesId, startDate, options?.endDate);
  const totalAttempts = maxRetries + 1;

  let lastError: unknown;
  for (let attempt = 0; attempt < totalAttempts; attempt++) {
    const spec = attempts[attempt % attempts.length];
    try {
      const fetchInit: RequestInit & { next?: { revalidate: number } } = {
        headers: spec.headers,
        signal: AbortSignal.timeout(timeoutMs),
      };
      if (options?.noCache) {
        fetchInit.cache = "no-store";
      } else {
        fetchInit.next = { revalidate: 3600 };
      }

      const response = await fetch(spec.url, fetchInit);
      if (!response.ok) {
        throw new Error(`FRED CSV error: ${response.status}`);
      }

      const text = await response.text();
      return parseFredCsv(text, {
        startDate,
        endDate: options?.endDate,
        limit: options?.limit,
      });
    } catch (error) {
      lastError = error;
      if (attempt + 1 < totalAttempts) {
        await sleep(1000 * (attempt + 1));
      }
    }
  }

  console.error(`Error fetching FRED CSV ${seriesId}:`, lastError);
  return [];
}
