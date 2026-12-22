"use client";

/**
 * Reads the text of a PDF in the browser with pdf.js, line by line, for
 * salary slips and CAS statements. The file stays on this device: nothing is uploaded and
 * nothing is kept once the lines are returned.
 */

/** Thrown when the PDF needs a password, or the one given was wrong. */
export class PdfPasswordNeeded extends Error {
  /** true when a password was given and it was wrong */
  readonly incorrect: boolean;

  /** Creates the error; `incorrect` says whether a password was already tried. */
  constructor(incorrect: boolean) {
    super(incorrect ? "That password didn't open the PDF." : "This PDF is password-protected.");
    this.name = "PdfPasswordNeeded";
    this.incorrect = incorrect;
  }
}

/** pdf.js's code for a missing password (its other password code means a wrong one). */
const NEED_PASSWORD = 1;

/** One piece of text and where it sits on the page. */
interface PlacedText {
  text: string;
  left: number;
  top: number;
}

/**
 * The PDF's text as lines, top to bottom on each page, pieces on the same line
 * joined left to right with wide spaces. Scanned slips (images) have no text
 * and give no lines.
 */
export async function readPdfLines(file: File, password?: string): Promise<string[]> {
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url).toString();
  const data = new Uint8Array(await file.arrayBuffer());
  const loadingTask = pdfjs.getDocument({ data, password, useWasm: false });
  let documentProxy;
  try {
    documentProxy = await loadingTask.promise;
  } catch (error) {
    await loadingTask.destroy();
    if (error && typeof error === "object" && (error as { name?: string }).name === "PasswordException") {
      throw new PdfPasswordNeeded((error as { code?: number }).code !== NEED_PASSWORD);
    }
    throw error;
  }
  const lines: string[] = [];
  try {
    for (let pageNumber = 1; pageNumber <= documentProxy.numPages; pageNumber += 1) {
      const page = await documentProxy.getPage(pageNumber);
      const content = await page.getTextContent();
      const pieces: PlacedText[] = [];
      for (const item of content.items) {
        if (!("str" in item) || !item.str.trim()) continue;
        pieces.push({ text: item.str.trim(), left: item.transform[4], top: item.transform[5] });
      }
      // Pieces within 3 points of each other vertically share a line.
      const rows = new Map<number, PlacedText[]>();
      for (const piece of pieces) {
        const rowKey = [...rows.keys()].find((top) => Math.abs(top - piece.top) <= 3) ?? piece.top;
        rows.set(rowKey, [...(rows.get(rowKey) ?? []), piece]);
      }
      for (const top of [...rows.keys()].sort((upper, lower) => lower - upper)) {
        lines.push(
          rows
            .get(top)!
            .sort((first, second) => first.left - second.left)
            .map((piece) => piece.text)
            .join("   "),
        );
      }
    }
  } finally {
    await loadingTask.destroy();
  }
  return lines;
}
