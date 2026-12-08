/**
 * U.S. Census Bureau — Value of Private Construction Put in Place (C30)
 * Private Data Center construction spending, seasonally adjusted annual rate (USD millions).
 * Source: https://www.census.gov/construction/c30/xlsx/privsatime.xlsx
 */

export const CENSUS_DATACENTER_URL =
  "https://www.census.gov/construction/c30/xlsx/privsatime.xlsx";

const MONTHS: Record<string, string> = {
  jan: "01",
  feb: "02",
  mar: "03",
  apr: "04",
  may: "05",
  jun: "06",
  jul: "07",
  aug: "08",
  sep: "09",
  oct: "10",
  nov: "11",
  dec: "12",
};

const EOCD_SIGNATURE = 0x06054b50;
const CD_SIGNATURE = 0x02014b50;
const LOCAL_SIGNATURE = 0x04034b50;

async function inflateRaw(bytes: Uint8Array): Promise<Uint8Array> {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const stream = new Blob([copy])
    .stream()
    .pipeThrough(new DecompressionStream("deflate-raw"));
  const out = await new Response(stream).arrayBuffer();
  return new Uint8Array(out);
}

/** Extract named text entries from a standard ZIP archive (store or deflate). */
export async function extractZipTextEntries(
  buffer: ArrayBuffer,
  targets: ReadonlySet<string>
): Promise<Map<string, string>> {
  const bytes = new Uint8Array(buffer);
  const view = new DataView(buffer);
  const decoder = new TextDecoder("utf-8");

  let eocd = -1;
  const minPos = Math.max(0, bytes.length - 65_557);
  for (let i = bytes.length - 22; i >= minPos; i--) {
    if (view.getUint32(i, true) === EOCD_SIGNATURE) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) {
    throw new Error("Invalid XLSX archive: missing ZIP directory");
  }

  const entryCount = view.getUint16(eocd + 10, true);
  let offset = view.getUint32(eocd + 16, true);
  const files = new Map<string, string>();

  for (let i = 0; i < entryCount && offset + 46 <= bytes.length; i++) {
    if (view.getUint32(offset, true) !== CD_SIGNATURE) break;
    const method = view.getUint16(offset + 10, true);
    const compSize = view.getUint32(offset + 20, true);
    const nameLen = view.getUint16(offset + 28, true);
    const extraLen = view.getUint16(offset + 30, true);
    const commentLen = view.getUint16(offset + 32, true);
    const localHeaderOffset = view.getUint32(offset + 42, true);
    const name = decoder.decode(bytes.subarray(offset + 46, offset + 46 + nameLen));
    offset += 46 + nameLen + extraLen + commentLen;

    if (!targets.has(name)) continue;
    if (
      localHeaderOffset + 30 > bytes.length ||
      view.getUint32(localHeaderOffset, true) !== LOCAL_SIGNATURE
    ) {
      continue;
    }

    const localNameLen = view.getUint16(localHeaderOffset + 26, true);
    const localExtraLen = view.getUint16(localHeaderOffset + 28, true);
    const dataStart = localHeaderOffset + 30 + localNameLen + localExtraLen;
    const compressed = bytes.subarray(dataStart, dataStart + compSize);

    let raw: Uint8Array;
    if (method === 0) {
      raw = compressed;
    } else if (method === 8) {
      raw = await inflateRaw(compressed);
    } else {
      throw new Error(`Unsupported ZIP compression method ${method} for ${name}`);
    }
    files.set(name, decoder.decode(raw));
  }

  return files;
}

function decodeXmlEntities(text: string): string {
  return text
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'");
}

function parseSharedStrings(xml: string | undefined): string[] {
  if (!xml) return [];
  const strings: string[] = [];
  const siPattern = /<si\b[^>]*>([\s\S]*?)<\/si>/g;
  const tPattern = /<t\b[^>]*>([\s\S]*?)<\/t>/g;
  let siMatch: RegExpExecArray | null;
  while ((siMatch = siPattern.exec(xml)) !== null) {
    let text = "";
    tPattern.lastIndex = 0;
    let tMatch: RegExpExecArray | null;
    while ((tMatch = tPattern.exec(siMatch[1])) !== null) {
      text += decodeXmlEntities(tMatch[1]);
    }
    strings.push(text);
  }
  return strings;
}

/** Parse Census C30 month labels like "Oct-26p", "Sep-26r", or "Jan-14" to YYYY-MM-01. */
export function parseCensusMonth(raw: string): string | null {
  const cleaned = raw.trim().replace(/[pr]+$/i, "");
  const match = /^([A-Za-z]{3})-(\d{2,4})$/.exec(cleaned);
  if (!match) return null;
  const month = MONTHS[match[1].toLowerCase()];
  if (!month) return null;
  const yearNum = Number(match[2]);
  if (!Number.isInteger(yearNum)) return null;
  const year =
    match[2].length === 4 ? yearNum : yearNum < 70 ? 2000 + yearNum : 1900 + yearNum;
  return `${year}-${month}-01`;
}

function parseSheetRows(
  sheetXml: string,
  sharedStrings: readonly string[]
): Array<Map<string, string>> {
  const rows: Array<Map<string, string>> = [];
  const rowPattern = /<row\b[^>]*>([\s\S]*?)<\/row>/g;
  const cellPattern = /<c\b([^>]*)>([\s\S]*?)<\/c>/g;
  let rowMatch: RegExpExecArray | null;

  while ((rowMatch = rowPattern.exec(sheetXml)) !== null) {
    const cells = new Map<string, string>();
    cellPattern.lastIndex = 0;
    let cellMatch: RegExpExecArray | null;
    while ((cellMatch = cellPattern.exec(rowMatch[1])) !== null) {
      const attrs = cellMatch[1];
      const body = cellMatch[2];
      const refMatch = /\br="([A-Z]+)\d+"/.exec(attrs);
      if (!refMatch) continue;
      const col = refMatch[1];
      const typeMatch = /\bt="([^"]+)"/.exec(attrs);
      const cellType = typeMatch?.[1] ?? "";

      let value = "";
      if (cellType === "inlineStr") {
        const tMatch = /<t\b[^>]*>([\s\S]*?)<\/t>/.exec(body);
        value = tMatch ? decodeXmlEntities(tMatch[1]) : "";
      } else {
        const vMatch = /<v>([\s\S]*?)<\/v>/.exec(body);
        const rawVal = vMatch ? vMatch[1].trim() : "";
        if (cellType === "s") {
          const idx = Number(rawVal);
          value = Number.isInteger(idx) ? (sharedStrings[idx] ?? "") : "";
        } else {
          value = rawVal;
        }
      }
      cells.set(col, value.trim());
    }
    if (cells.size > 0) rows.push(cells);
  }

  return rows;
}

/**
 * Pure parser for U.S. Census Bureau `privsatime.xlsx` workbook.
 * Extracts the private "Data center" column (USD millions, SAAR), sorted oldest first.
 */
export async function parseCensusDatacenterXlsx(
  buffer: ArrayBuffer
): Promise<Array<{ date: string; value: number }>> {
  const entries = await extractZipTextEntries(
    buffer,
    new Set(["xl/sharedStrings.xml", "xl/worksheets/sheet1.xml"])
  );
  const sheetXml = entries.get("xl/worksheets/sheet1.xml");
  if (!sheetXml) {
    throw new Error("Census workbook missing xl/worksheets/sheet1.xml");
  }

  const sharedStrings = parseSharedStrings(entries.get("xl/sharedStrings.xml"));
  const rows = parseSheetRows(sheetXml, sharedStrings);

  let dateCol = "A";
  let datacenterCol: string | null = null;
  let headerIndex = -1;

  for (let i = 0; i < Math.min(rows.length, 20); i++) {
    const row = rows[i];
    for (const [col, text] of row.entries()) {
      const norm = text.replace(/\s+/g, " ").trim().toLowerCase();
      if (norm === "date") dateCol = col;
      if (norm === "data center") {
        datacenterCol = col;
        headerIndex = i;
      }
    }
    if (datacenterCol) break;
  }

  if (!datacenterCol) {
    throw new Error("Census workbook missing Data center column");
  }

  const byDate = new Map<string, number>();
  for (let i = headerIndex + 1; i < rows.length; i++) {
    const row = rows[i];
    const dateRaw = row.get(dateCol);
    const valRaw = row.get(datacenterCol);
    if (!dateRaw || !valRaw) continue;
    const date = parseCensusMonth(dateRaw);
    if (!date) continue;
    const value = Number(valRaw.replace(/,/g, ""));
    if (!Number.isFinite(value) || value <= 0) continue;
    byDate.set(date, value);
  }

  return [...byDate.entries()]
    .map(([date, value]) => ({ date, value }))
    .sort((a, b) => a.date.localeCompare(b.date));
}

export async function fetchDatacenterSpending(options?: {
  timeoutMs?: number;
  noCache?: boolean;
}): Promise<Array<{ date: string; value: number }>> {
  try {
    const fetchInit: RequestInit & { next?: { revalidate: number } } = {
      headers: {
        Accept:
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,*/*",
        "User-Agent": "buffetr/1.0",
      },
      signal: AbortSignal.timeout(options?.timeoutMs ?? 12_000),
    };
    if (options?.noCache) {
      fetchInit.cache = "no-store";
    } else {
      fetchInit.next = { revalidate: 3600 };
    }

    const response = await fetch(CENSUS_DATACENTER_URL, fetchInit);
    if (!response.ok) {
      throw new Error(`Census C30 error: ${response.status}`);
    }
    const buffer = await response.arrayBuffer();
    return await parseCensusDatacenterXlsx(buffer);
  } catch (error) {
    console.error("Error fetching Census data center spending:", error);
    return [];
  }
}
