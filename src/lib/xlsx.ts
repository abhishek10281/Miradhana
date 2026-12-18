/**
 * Reads the first worksheet of an Excel (.xlsx) file into rows of text, in the
 * browser, with no dependency: an .xlsx file is a zip of XML files, so this
 * finds the sheet in the zip, inflates it with the built-in DecompressionStream
 * and reads its cells. Dates come back as Excel day numbers (e.g. "46000");
 * `dateOf` in insights.ts turns those into dates.
 *
 * Old binary .xls files are a different format and are not read here.
 */

interface ZipEntry {
  name: string;
  method: number;
  compressedSize: number;
  localHeaderOffset: number;
}

const END_OF_DIRECTORY = 0x06054b50;
const DIRECTORY_ENTRY = 0x02014b50;

/** Every file listed in the zip's central directory. */
function zipEntries(bytes: Uint8Array): ZipEntry[] {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let endOffset = -1;
  for (let offset = bytes.length - 22; offset >= Math.max(0, bytes.length - 22 - 65535); offset--) {
    if (view.getUint32(offset, true) === END_OF_DIRECTORY) {
      endOffset = offset;
      break;
    }
  }
  if (endOffset < 0) throw new Error("This isn't an Excel (.xlsx) file.");
  const entryCount = view.getUint16(endOffset + 10, true);
  let offset = view.getUint32(endOffset + 16, true);
  const decoder = new TextDecoder();
  const entries: ZipEntry[] = [];
  for (let entryIndex = 0; entryIndex < entryCount; entryIndex++) {
    if (view.getUint32(offset, true) !== DIRECTORY_ENTRY) break;
    const nameLength = view.getUint16(offset + 28, true);
    const extraLength = view.getUint16(offset + 30, true);
    const commentLength = view.getUint16(offset + 32, true);
    entries.push({
      method: view.getUint16(offset + 10, true),
      compressedSize: view.getUint32(offset + 20, true),
      localHeaderOffset: view.getUint32(offset + 42, true),
      name: decoder.decode(bytes.subarray(offset + 46, offset + 46 + nameLength)),
    });
    offset += 46 + nameLength + extraLength + commentLength;
  }
  return entries;
}

/** The unpacked text of one zip entry (stored or deflated). */
async function entryText(bytes: Uint8Array, entry: ZipEntry): Promise<string> {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const nameLength = view.getUint16(entry.localHeaderOffset + 26, true);
  const extraLength = view.getUint16(entry.localHeaderOffset + 28, true);
  const start = entry.localHeaderOffset + 30 + nameLength + extraLength;
  const packed = bytes.slice(start, start + entry.compressedSize);
  if (entry.method === 0) return new TextDecoder().decode(packed);
  if (entry.method !== 8) throw new Error("This Excel file uses a compression Miradhana can't read. Save it again as .xlsx or CSV.");
  const stream = new Blob([packed]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
  return new Response(stream).text();
}

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
const decodeXml = (text: string) =>
  text.replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos);/gi, (_, entity: string) =>
    entity.startsWith("#x") || entity.startsWith("#X") ? String.fromCodePoint(parseInt(entity.slice(2), 16)) : entity.startsWith("#") ? String.fromCodePoint(Number(entity.slice(1))) : ENTITIES[entity.toLowerCase()],
  );

/** Text of every <t> run inside a piece of XML, joined. */
const runsText = (xml: string) => [...xml.matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)].map((match) => decodeXml(match[1])).join("");

/** "B12" → 1 (zero-based column index). */
const columnIndex = (reference: string) => {
  const letters = reference.match(/^[A-Z]+/)?.[0] ?? "A";
  return [...letters].reduce((total, letter) => total * 26 + letter.charCodeAt(0) - 64, 0) - 1;
};

/** Rows of the first worksheet as text cells, empty rows left out. */
export async function readXlsx(data: ArrayBuffer | Uint8Array): Promise<string[][]> {
  const bytes = data instanceof Uint8Array ? data : new Uint8Array(data);
  const entries = zipEntries(bytes);
  const sheets = entries.filter((entry) => /^xl\/worksheets\/sheet\d+\.xml$/.test(entry.name)).sort((left, right) => Number(left.name.match(/\d+/)![0]) - Number(right.name.match(/\d+/)![0]));
  if (!sheets.length) throw new Error("No worksheet found in this Excel file.");
  const sharedEntry = entries.find((entry) => entry.name === "xl/sharedStrings.xml");
  const shared = sharedEntry ? [...(await entryText(bytes, sharedEntry)).matchAll(/<si>([\s\S]*?)<\/si>/g)].map((match) => runsText(match[1])) : [];
  const sheetXml = await entryText(bytes, sheets[0]);
  const rows: string[][] = [];
  for (const rowMatch of sheetXml.matchAll(/<row\b[^>]*>([\s\S]*?)<\/row>/g)) {
    const row: string[] = [];
    let nextColumn = 0;
    for (const cellMatch of rowMatch[1].matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const attributes = cellMatch[1];
      const inner = cellMatch[2] ?? "";
      const reference = attributes.match(/\br="([A-Z]+)\d*"/)?.[1];
      const column = reference ? columnIndex(reference) : nextColumn;
      nextColumn = column + 1;
      const type = attributes.match(/\bt="(\w+)"/)?.[1] ?? "n";
      const rawValue = inner.match(/<v>([\s\S]*?)<\/v>/)?.[1];
      const value = type === "s" ? (shared[Number(rawValue)] ?? "") : type === "inlineStr" ? runsText(inner) : rawValue != null ? decodeXml(rawValue) : "";
      while (row.length < column) row.push("");
      row[column] = value;
    }
    if (row.some((cell) => cell.trim())) rows.push(row);
  }
  return rows;
}
