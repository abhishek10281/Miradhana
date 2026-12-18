/** Funds view: per-fund detail rows, sorting and the summary strip. Pure; tested in scripts/test-funds.ts. */
import type { Fund } from "./types";

/** A fund as shown in the Funds table. */
export interface FundRow {
  fund: Fund;
  gain: number;
  /** % on money put in */
  gainPct: number;
  /** % of all mutual fund value today */
  share: number;
  /** annualised since tracking, when known */
  xirr: number | null;
}

/** Columns the Funds table can be sorted by. */
export type FundSort = "value" | "gain" | "gainPct" | "invested" | "sip" | "name";
export const FUND_SORTS: { id: FundSort; label: string }[] = [
  { id: "value", label: "Value today" },
  { id: "gainPct", label: "Return %" },
  { id: "gain", label: "Gain ₹" },
  { id: "invested", label: "Put in" },
  { id: "sip", label: "Monthly SIP" },
  { id: "name", label: "Name" },
];

/** One row per fund for the Funds table: gain, gain %, share of the portfolio and XIRR. */
export function fundRows(funds: Fund[], xirrById: Record<string, number | null> = {}): FundRow[] {
  const total = funds.reduce((sum, fund) => sum + fund.current, 0);
  return funds.map((fund) => {
    const gain = fund.current - fund.invested;
    return { fund, gain, gainPct: fund.invested ? (gain / fund.invested) * 100 : 0, share: total ? (fund.current / total) * 100 : 0, xirr: xirrById[fund.id] ?? null };
  });
}

/** Sort fund rows by the chosen column (names A–Z, numbers largest first). */
export function sortRows(rows: FundRow[], by: FundSort): FundRow[] {
  const key = (fundRow: FundRow): number | string =>
    by === "value" ? fundRow.fund.current : by === "gain" ? fundRow.gain : by === "gainPct" ? fundRow.gainPct : by === "invested" ? fundRow.fund.invested : by === "sip" ? fundRow.fund.sip : fundRow.fund.name.toLowerCase();
  return [...rows].sort((left, right) => {
    const leftValue = key(left);
    const rightValue = key(right);
    return typeof leftValue === "string" ? leftValue.localeCompare(rightValue as string) : (rightValue as number) - (leftValue as number);
  });
}

/** Totals and highlights for the Funds summary: value, gain, monthly SIP, best, weakest and largest fund. */
export function fundSummary(rows: FundRow[]) {
  const invested = rows.reduce((total, row) => total + row.fund.invested, 0);
  const current = rows.reduce((total, row) => total + row.fund.current, 0);
  const sip = rows.reduce((total, row) => total + row.fund.sip, 0);
  const ranked = rows.filter((row) => row.fund.invested > 0).sort((left, right) => right.gainPct - left.gainPct);
  return {
    count: rows.length,
    invested,
    current,
    gain: current - invested,
    gainPct: invested ? ((current - invested) / invested) * 100 : 0,
    sip,
    running: rows.filter((row) => row.fund.sip > 0).length,
    best: ranked[0] ?? null,
    worst: ranked.length > 1 ? ranked[ranked.length - 1] : null,
    biggest: [...rows].sort((left, right) => right.fund.current - left.fund.current)[0] ?? null,
  };
}

/** "MIRAE ASSET ELSS TAX SAVER FUND - DIRECT PLAN" → "Mirae Asset ELSS Tax Saver Fund", plan kept separately. */
export function splitName(name: string): { short: string; plan: string | null } {
  const match = name.match(/^(.*?)\s*-\s*(direct|regular)(\s+plan)?(.*)$/i);
  const base = (match ? match[1] : name).trim();
  const short = base === base.toUpperCase() ? base.toLowerCase().replace(/\b([a-z])/g, (letter) => letter.toUpperCase()).replace(/\b(Elss|Etf|Hdfc|Icici|Sbi|Uti|Ppfas|Nifty|Psu|Us|Lic|Idfc|Dsp|Hsbc)\b/g, (word) => word.toUpperCase()) : base;
  return { short, plan: match ? `${match[2][0].toUpperCase()}${match[2].slice(1).toLowerCase()}` : null };
}
