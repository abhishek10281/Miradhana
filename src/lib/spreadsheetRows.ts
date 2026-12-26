import { parseCsv } from "./insights";
import { readXlsx } from "./xlsx";

/** Rows of a CSV or Excel (.xlsx) file the person picked, read on this device. Throws with what to do instead for .xls and PDF files. */
export async function readSpreadsheetRows(upload: File): Promise<string[][]> {
  const name = upload.name.toLowerCase();
  if (name.endsWith(".xlsx")) return readXlsx(await upload.arrayBuffer());
  if (name.endsWith(".xls")) throw new Error("Old Excel (.xls) files can't be read here. Open it and save as .xlsx or CSV, then import that.");
  if (name.endsWith(".pdf")) throw new Error("PDF files can't be read here. Download it as CSV or Excel instead.");
  return parseCsv((await upload.text()).replace(/^\uFEFF/, ""));
}
