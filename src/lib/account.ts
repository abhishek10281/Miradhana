/**
 * Account data: pure helpers for the export (JSON and CSV) and for deleting
 * an account. Database access lives in `accountDb.ts`.
 */

/** A cell in a CSV file. */
type CsvCell = string | number | boolean | null | undefined;

/** One column of a CSV export: its header and how to read it from a row. */
export interface CsvColumn<Row> {
  header: string;
  value: (row: Row) => CsvCell;
}

/**
 * Quotes a cell when needed, and defuses text a spreadsheet would run as a
 * formula (starting with = + - @ or a tab) by prefixing an apostrophe.
 * Numbers are left as they are, so negative amounts stay numbers.
 */
export function csvCell(value: CsvCell): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "number") return Number.isFinite(value) ? String(value) : "";
  let text = String(value);
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

/** Rows as CSV text (CRLF line endings, header first), ready to download. */
export function toCsv<Row>(rows: Row[], columns: CsvColumn<Row>[]): string {
  const lines = [columns.map((column) => csvCell(column.header)).join(",")];
  for (const row of rows) lines.push(columns.map((column) => csvCell(column.value(row))).join(","));
  return `${lines.join("\r\n")}\r\n`;
}

/** One holding from the latest saved snapshot. */
export interface HoldingRow {
  kind: string;
  instrument_id: string;
  name: string;
  category: string | null;
  units: number;
  invested: number;
  current: number;
  /** the broker it sits at (migration 0010); missing on older databases */
  broker?: string | null;
}

/** Columns of holdings.csv. */
export const HOLDING_COLUMNS: CsvColumn<HoldingRow & { taken_at: string }>[] = [
  { header: "snapshot_taken_at", value: (row) => row.taken_at },
  { header: "kind", value: (row) => (row.kind === "mf" ? "fund" : row.kind) },
  { header: "instrument_id", value: (row) => row.instrument_id },
  { header: "name", value: (row) => row.name },
  { header: "category", value: (row) => row.category },
  { header: "units", value: (row) => Number(row.units) },
  { header: "invested", value: (row) => Number(row.invested) },
  { header: "current_value", value: (row) => Number(row.current) },
  { header: "gain", value: (row) => Math.round((Number(row.current) - Number(row.invested)) * 100) / 100 },
  { header: "broker", value: (row) => row.broker ?? "" },
];

/** One entry of the money in/out log (`investments`). */
export interface HistoryRow {
  at: string;
  kind: string;
  instrument_id: string;
  name: string;
  type: string;
  amount: number;
  units_delta: number | null;
}

/** Columns of history.csv, oldest first. */
export const HISTORY_COLUMNS: CsvColumn<HistoryRow>[] = [
  { header: "date", value: (row) => row.at },
  { header: "kind", value: (row) => (row.kind === "mf" ? "fund" : row.kind) },
  { header: "instrument_id", value: (row) => row.instrument_id },
  { header: "name", value: (row) => row.name },
  { header: "type", value: (row) => row.type },
  { header: "amount", value: (row) => Number(row.amount) },
  { header: "units_change", value: (row) => (row.units_delta === null ? null : Number(row.units_delta)) },
];

/** What the export route can produce. */
export type ExportFormat = "json" | "holdings" | "history";

/** Reads `?format=`: json (default), holdings or history; anything else is null. */
export function exportFormat(value: string | null): ExportFormat | null {
  if (!value || value === "json") return "json";
  return value === "holdings" || value === "history" ? value : null;
}

/** Download file name, e.g. `miradhana-export-2026-12-15.json` or `miradhana-holdings-2026-12-15.csv`. */
export function exportFileName(format: ExportFormat, now: Date): string {
  const day = now.toISOString().slice(0, 10);
  return format === "json" ? `miradhana-export-${day}.json` : `miradhana-${format}-${day}.csv`;
}

/** Columns never exported: encrypted secrets and tokens, useless outside this server and risky to hand around. */
const isSecretColumn = (column: string) => column.endsWith("_enc") || column === "api_key";

/** A row without its secret columns. */
export function withoutSecrets<Row extends Record<string, unknown>>(row: Row): Partial<Row> {
  return Object.fromEntries(Object.entries(row).filter(([column]) => !isSecretColumn(column))) as Partial<Row>;
}

/** The phrase someone types to confirm deleting their account: their own email. */
export const confirmationMatches = (typed: unknown, email: string) => typeof typed === "string" && typed.trim().toLowerCase() === email.toLowerCase();

/**
 * Whether this person may delete their account. Owners come from
 * MIRADHANA_OWNER_EMAILS; the last one can't delete themselves, or nobody could
 * manage invites any more.
 */
export function deletionBlockedReason(email: string, ownerEmails: string[]): string | null {
  const owner = ownerEmails.includes(email.toLowerCase());
  if (owner && ownerEmails.length <= 1) return "You're the only owner. Add another owner to MIRADHANA_OWNER_EMAILS before deleting your account.";
  return null;
}
