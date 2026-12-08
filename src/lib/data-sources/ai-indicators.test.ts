import assert from "node:assert/strict";
import test from "node:test";
import { deflateRawSync } from "node:zlib";
import { parseAnthropicChart } from "./anthropic";
import { parseCensusDatacenterXlsx, parseCensusMonth } from "./datacenter";
import { buildOverlay, hoverReadings } from "../overlay";
import { stickerNumber } from "../verdict";

/** Minimal ZIP builder (store or raw-deflate) to test XLSX parsing without network calls. */
function makeZip(entries: Array<{ name: string; text: string; deflate?: boolean }>): ArrayBuffer {
  const encoder = new TextEncoder();
  const localParts: Uint8Array[] = [];
  const cdParts: Uint8Array[] = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBytes = encoder.encode(entry.name);
    const rawBytes = encoder.encode(entry.text);
    const dataBytes = entry.deflate ? new Uint8Array(deflateRawSync(rawBytes)) : rawBytes;
    const method = entry.deflate ? 8 : 0;

    const local = new Uint8Array(30 + nameBytes.length + dataBytes.length);
    const lv = new DataView(local.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(8, method, true);
    lv.setUint32(18, dataBytes.length, true);
    lv.setUint32(22, rawBytes.length, true);
    lv.setUint16(26, nameBytes.length, true);
    local.set(nameBytes, 30);
    local.set(dataBytes, 30 + nameBytes.length);
    localParts.push(local);

    const cd = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(cd.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(10, method, true);
    cv.setUint32(20, dataBytes.length, true);
    cv.setUint32(24, rawBytes.length, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint32(42, offset, true);
    cd.set(nameBytes, 46);
    cdParts.push(cd);

    offset += local.length;
  }

  const cdSize = cdParts.reduce((sum, part) => sum + part.length, 0);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, entries.length, true);
  ev.setUint16(10, entries.length, true);
  ev.setUint32(12, cdSize, true);
  ev.setUint32(16, offset, true);

  const total = offset + cdSize + eocd.length;
  const out = new Uint8Array(total);
  let pos = 0;
  for (const part of [...localParts, ...cdParts, eocd]) {
    out.set(part, pos);
    pos += part.length;
  }
  return out.buffer;
}

test("parseCensusMonth parses preliminary/revised suffixes and 2-digit years", () => {
  assert.equal(parseCensusMonth("Oct-26p"), "2026-10-01");
  assert.equal(parseCensusMonth("Sep-26r"), "2026-09-01");
  assert.equal(parseCensusMonth("Jan-14"), "2014-01-01");
  assert.equal(parseCensusMonth("Dec-99"), "1999-12-01");
  assert.equal(parseCensusMonth("Footnote 1"), null);
});

test("parseCensusDatacenterXlsx extracts Data center column from deflated XLSX workbook", async () => {
  const sharedStrings = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    "<sst>",
    "<si><t>Date</t></si>",
    "<si><t>Office</t></si>",
    "<si><t>Data center</t></si>",
    "<si><t>Oct-26p</t></si>",
    "<si><t>Sep-26r</t></si>",
    "<si><t>Jan-14</t></si>",
    "</sst>",
  ].join("");

  const sheet1 = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    "<worksheet><sheetData>",
    '<row r="4"><c r="A4" t="s"><v>0</v></c><c r="H4" t="s"><v>1</v></c><c r="J4" t="s"><v>2</v></c></row>',
    '<row r="5"><c r="A5" t="s"><v>3</v></c><c r="H5"><v>154045</v></c><c r="J5"><v>105186</v></c></row>',
    '<row r="6"><c r="A6" t="s"><v>4</v></c><c r="H6"><v>147041</v></c><c r="J6"><v>97392</v></c></row>',
    '<row r="7"><c r="A7" t="s"><v>5</v></c><c r="H7"><v>40000</v></c><c r="J7"><v>1637</v></c></row>',
    "</sheetData></worksheet>",
  ].join("");

  const zip = makeZip([
    { name: "xl/sharedStrings.xml", text: sharedStrings, deflate: true },
    { name: "xl/worksheets/sheet1.xml", text: sheet1, deflate: true },
  ]);

  const points = await parseCensusDatacenterXlsx(zip);
  assert.deepEqual(points, [
    { date: "2014-01-01", value: 1637 },
    { date: "2026-09-01", value: 97392 },
    { date: "2026-10-01", value: 105186 },
  ]);
});

test("parseAnthropicChart extracts sorted ANT daily closes and skips nulls", () => {
  const points = parseAnthropicChart({
    chart: {
      result: [
        {
          timestamp: [1795098600, 1795185000, 1796740200],
          indicators: {
            quote: [{ close: [97.170001, null, 116.800003] }],
          },
        },
      ],
    },
  });

  assert.deepEqual(points, [
    { date: "2026-11-19", value: 97.17 },
    { date: "2026-12-08", value: 116.8 },
  ]);
});

test("datacenter and anthropic formatting and overlay readings match board conventions", () => {
  assert.equal(stickerNumber("datacenter_spend", 105186), "105.2B");
  assert.equal(stickerNumber("datacenter_spend", 1637), "1.6B");
  assert.equal(stickerNumber("anthropic_stock", 116.8), "116.80");

  const { draw, legend } = buildOverlay(
    {
      buffett_indicator: [
        { date: "2026-10-01", value: 215 },
        { date: "2026-11-19", value: 220 },
        { date: "2026-12-08", value: 225 },
      ],
      datacenter_spend: [
        { date: "2026-09-01", value: 97392 },
        { date: "2026-10-01", value: 105186 },
      ],
      anthropic_stock: [
        { date: "2026-11-19", value: 97.17 },
        { date: "2026-12-08", value: 116.8 },
      ],
    },
    "ALL",
    "#fb4d5a"
  );

  assert.ok(legend.some((entry) => entry.slug === "datacenter" && entry.name === "Data Ctrs"));
  assert.ok(legend.some((entry) => entry.slug === "anthropic" && entry.name === "ANT"));

  const rows = hoverReadings(draw, "2026-12-08");
  assert.deepEqual(
    rows.map((row) => [row.slug, row.value, row.held]),
    [
      ["buffett", "225", false],
      ["datacenter", "105.2B", true],
      ["anthropic", "116.80", false],
    ]
  );
});
