import type { BrokerId } from "@/lib/brokers";
import { fundCategory } from "@/lib/instruments";
import type { Holding } from "@/lib/types";

/**
 * Consolidated account statements (CAS) from CAMS and KFintech: reading the
 * fund rows out of the statement's text, working out which of them a
 * connected broker already counts, and the server's check of what the browser
 * sends. The PDF itself is read in the browser (src/lib/readPdfText.ts); only
 * {@link CasFund} rows ever leave it. Design record: docs/specs/cas-import.md.
 */

/** One fund in one folio of a CAS: the only fields that leave the browser. */
export interface CasFund {
  isin: string;
  /** scheme name, without the scheme code or the ISIN */
  name: string;
  /** folio number as the statement writes it, spaces removed: "9900112/0" */
  folio: string;
  units: number;
  /** total cost value */
  invested: number;
  /** market value on the statement's date */
  current: number;
}

/** What a CAS gave: its funds with units, the date its values are from, and what couldn't be read. */
export interface CasStatement {
  funds: CasFund[];
  /** ISO date of the statement's market values, when it says */
  asOf: string | null;
  problems: string[];
}

/** The fields a {@link CasFund} has, in order; the server accepts exactly these. */
const CAS_FIELDS = ["isin", "name", "folio", "units", "invested", "current"] as const;

/** An Indian ISIN as mutual funds use it: IN, nine letters or digits, a check digit. */
const ISIN_PATTERN = /^IN[A-Z0-9]{9}[0-9]$/;
const ISIN_IN_LINE = /\bISIN\s*:?\s*(IN[A-Z0-9]{9}[0-9])/;
const FOLIO_IN_LINE = /Folio\s*No\.?\s*:?\s*([A-Z0-9]+(?:\s*\/\s*[A-Z0-9]+)?)/i;
/** A scheme code at the start of a scheme line: "B205RG-", "128TSGPG - ", "M110-". */
const SCHEME_CODE = /^(?=[A-Z0-9]*\d)[A-Z0-9]{2,12}\s*-\s*/;
const CLOSING = /Closing\s+Unit\s+Balance\s*:?\s*(-?[\d,]+(?:\.\d+)?)/i;
const COST = /(?:Total\s+)?Cost\s+Value\s*:?\s*(?:INR|Rs\.?)?\s*(-?[\d,]+(?:\.\d+)?)/i;
const MARKET = /(?:Market\s+Value|Valuation)\s+on\s+(\d{1,2}-[A-Za-z]{3}-\d{4})\s*:?\s*(?:INR|Rs\.?)?\s*(-?[\d,]+(?:\.\d+)?)/i;
const NAV = /NAV\s+on\s+(\d{1,2}-[A-Za-z]{3}-\d{4})\s*:?\s*(?:INR|Rs\.?)?\s*([\d,]+(?:\.\d+)?)/i;

/** A PAN: five letters, four digits, a letter. */
const PAN_PATTERN = /\b[A-Z]{5}[0-9]{4}[A-Z]\b/;
/** Anything shaped like an e-mail address. */
const EMAIL_PATTERN = /[^\s@"'<>]+@[^\s@"'<>]+\.[A-Za-z]{2,}/;

const MONTHS: Record<string, string> = { jan: "01", feb: "02", mar: "03", apr: "04", may: "05", jun: "06", jul: "07", aug: "08", sep: "09", oct: "10", nov: "11", dec: "12" };

/** "1,20,000.50" → 120000.5; NaN when it isn't a number. */
function amount(text: string): number {
  return Number(text.replace(/,/g, ""));
}

/** "18-Dec-2026" → "2026-12-18"; null when the month isn't known. */
function isoDate(text: string): string | null {
  const [day, month, year] = text.split("-");
  const monthNumber = MONTHS[month?.toLowerCase() ?? ""];
  return monthNumber ? `${year}-${monthNumber}-${day.padStart(2, "0")}` : null;
}

/** Folio numbers compared without spaces: "9900112 / 0" → "9900112/0". */
export function normalizeFolio(folio: string): string {
  return folio.replace(/\s+/g, "").toUpperCase();
}

/** A scheme name with its code, "(Non-Demat)" notes and stray dashes taken off, and nothing shaped like a PAN or e-mail. */
function cleanName(text: string): string {
  return text
    .replace(SCHEME_CODE, "")
    .replace(/\((?:Non-)?Demat\)/gi, "")
    .replace(new RegExp(PAN_PATTERN.source, "g"), "")
    .replace(new RegExp(EMAIL_PATTERN.source, "g"), "")
    .replace(/[\s-]+$/, "")
    .replace(/^[\s-]+/, "")
    .replace(/\s{2,}/g, " ")
    .trim();
}

/** Whether a scheme name has enough letters to be one. */
function hasName(text: string): boolean {
  return (text.match(/[A-Za-z]/g) ?? []).length >= 3;
}

/**
 * The funds in a CAS, from the PDF's text lines (top to bottom). A "Folio No"
 * line sets the folio; a line naming an ISIN starts a scheme; its "Closing
 * Unit Balance" line (with the next line, where the values sometimes wrap)
 * gives units, cost and market value. Funds with no units left are dropped.
 * Only the fields of {@link CasFund} are kept: names, addresses, PAN, contact
 * details and transactions on the page are never returned.
 */
export function parseCasLines(lines: string[]): CasStatement {
  const problems: string[] = [];
  if (!lines.some((line) => line.trim())) return { funds: [], asOf: null, problems: ["This PDF has no text in it (a scanned copy?). Download the statement again from CAMS or KFintech."] };
  const funds: CasFund[] = [];
  let folio = "";
  let scheme: { isin: string; name: string; folio: string } | null = null;
  let asOf: string | null = null;
  let sawCas = false;

  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index];
    const folioMatch = FOLIO_IN_LINE.exec(line);
    if (folioMatch) {
      folio = normalizeFolio(folioMatch[1]);
      sawCas = true;
    }
    const isinMatch = ISIN_IN_LINE.exec(line);
    if (isinMatch) {
      sawCas = true;
      if (scheme) problems.push(`Couldn't find the closing balance of ${scheme.name || scheme.isin}.`);
      let name = cleanName(line.slice(0, isinMatch.index).replace(/-?\s*$/, ""));
      const previous = lines[index - 1] ?? "";
      if (!SCHEME_CODE.test(line.trim()) && SCHEME_CODE.test(previous.trim()) && !ISIN_IN_LINE.test(previous)) {
        name = cleanName(`${previous} ${name}`);
      }
      scheme = { isin: isinMatch[1], name: hasName(name) ? name : isinMatch[1], folio };
      continue;
    }
    const closingMatch = CLOSING.exec(line);
    if (closingMatch && scheme) {
      const closingText = `${line}   ${lines[index + 1] ?? ""}`;
      const units = amount(closingMatch[1]);
      const cost = COST.exec(closingText);
      const market = MARKET.exec(closingText);
      const nav = NAV.exec(closingText);
      const date = market?.[1] ?? nav?.[1];
      if (date) {
        const iso = isoDate(date);
        if (iso && (!asOf || iso > asOf)) asOf = iso;
      }
      const current = market ? amount(market[2]) : nav ? units * amount(nav[2]) : Number.NaN;
      if (!Number.isFinite(units) || !Number.isFinite(current)) {
        problems.push(`Couldn't read the units or value of ${scheme.name}.`);
      } else if (units > 0.0005) {
        if (!cost) problems.push(`${scheme.name}: the statement has no cost value, so its gain shows as zero.`);
        const invested = cost ? amount(cost[1]) : current;
        funds.push({ isin: scheme.isin, name: scheme.name, folio: scheme.folio, units, invested: Number.isFinite(invested) ? invested : current, current });
      }
      scheme = null;
    }
  }
  if (scheme) problems.push(`Couldn't find the closing balance of ${scheme.name || scheme.isin}.`);
  if (!sawCas) return { funds: [], asOf: null, problems: ["This doesn't look like a CAS from CAMS or KFintech: no folios or ISINs in it."] };
  if (!funds.length && !problems.length) problems.push("The statement lists no funds with units left.");
  return { funds, asOf, problems };
}

/** How much of one CAS row a save adds, and which brokers already count the rest. */
export interface CasRow {
  fund: CasFund;
  /** what this row adds under the CAS pill (all zero when a broker already counts it) */
  adds: { units: number; invested: number; current: number };
  /** brokers that already hold this fund, when some or all of the row is left out */
  alreadyAt: BrokerId[];
}

/** {@link casRemainder}'s answer: each row's share, and the CAS funds to save. */
export interface CasRemainder {
  rows: CasRow[];
  /** one holding per ISIN, ready for a broker read of `cas` */
  funds: Holding[];
}

/** Rounds units to 4 places and rupees to paise, so scaled rows don't carry float dust. */
function rounded(part: { units: number; invested: number; current: number }) {
  return { units: Math.round(part.units * 10_000) / 10_000, invested: Math.round(part.invested * 100) / 100, current: Math.round(part.current * 100) / 100 };
}

/**
 * The part of a CAS that no connected broker counts yet. A CAS lists every
 * folio, including those held through brokers. For each ISIN: a CAS folio
 * equal to the folio a broker reports is left out whole; otherwise the units
 * other brokers already hold are taken off the statement's total and the rest
 * added, cost and value scaled the same way, never below zero. `portfolio` is
 * the current consolidated funds with their broker parts; parts already from
 * `cas` are ignored, since a new statement replaces them.
 */
export function casRemainder(statement: CasFund[], portfolio: Holding[]): CasRemainder {
  const byIsin = new Map<string, CasFund[]>();
  for (const fund of statement) byIsin.set(fund.isin, [...(byIsin.get(fund.isin) ?? []), fund]);
  const rows: CasRow[] = [];
  const funds: Holding[] = [];

  for (const [isin, entries] of byIsin) {
    const held = portfolio.find((holding) => holding.id === isin);
    const parts = (held?.brokers ?? []).filter((part) => part.broker !== "cas" && part.units > 0);
    const brokers = [...new Set(parts.map((part) => part.broker))];
    const unitsElsewhere = parts.reduce((sum, part) => sum + part.units, 0);
    const heldFolio = held?.folio ? normalizeFolio(held.folio) : "";
    const folioMatch = heldFolio && brokers.length ? entries.some((entry) => entry.folio === heldFolio) : false;

    let entryRows: CasRow[];
    if (folioMatch) {
      entryRows = entries.map((entry) => (entry.folio === heldFolio ? { fund: entry, adds: { units: 0, invested: 0, current: 0 }, alreadyAt: brokers } : { fund: entry, adds: rounded(entry), alreadyAt: [] }));
    } else {
      const total = entries.reduce((sum, entry) => sum + entry.units, 0);
      const share = total > 0 ? Math.max(0, total - unitsElsewhere) / total : 0;
      entryRows = entries.map((entry) => ({ fund: entry, adds: rounded({ units: entry.units * share, invested: entry.invested * share, current: entry.current * share }), alreadyAt: share < 1 ? brokers : [] }));
    }
    rows.push(...entryRows);

    const added = entryRows.filter((row) => row.adds.units > 0);
    if (!added.length) continue;
    const units = added.reduce((sum, row) => sum + row.adds.units, 0);
    const invested = added.reduce((sum, row) => sum + row.adds.invested, 0);
    const current = added.reduce((sum, row) => sum + row.adds.current, 0);
    const name = added[0].fund.name;
    funds.push({
      id: isin,
      name,
      folio: added[0].fund.folio,
      category: held?.category ?? fundCategory(name),
      units,
      avgNav: units ? invested / units : 0,
      lastNav: units ? current / units : 0,
      invested,
      current,
    });
  }
  return { rows, funds };
}

/** Largest number of fund rows one upload may carry. */
const MAX_FUNDS = 500;

/**
 * The server's check of a CAS upload's raw body, `{ broker: "cas", funds }`.
 * Refuses anything shaped like a PAN or e-mail address anywhere in it, keys
 * other than the expected ones, and numbers that aren't finite and
 * non-negative. Answers the funds, or the reason it was refused.
 */
export function validateCasUpload(raw: string): { funds: CasFund[] } | { error: string } {
  if (PAN_PATTERN.test(raw)) return { error: "The upload contains something shaped like a PAN. Only fund rows can be sent." };
  if (EMAIL_PATTERN.test(raw)) return { error: "The upload contains an e-mail address. Only fund rows can be sent." };
  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return { error: "Body must be JSON: { broker, funds }." };
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) return { error: "Body must be JSON: { broker, funds }." };
  const keys = Object.keys(body);
  if (keys.some((key) => key !== "broker" && key !== "funds")) return { error: "Only broker and funds can be sent." };
  const { broker, funds } = body as { broker?: unknown; funds?: unknown };
  if (broker !== "cas") return { error: "This check is for CAS uploads." };
  if (!Array.isArray(funds) || !funds.length) return { error: "No funds in the upload." };
  if (funds.length > MAX_FUNDS) return { error: `At most ${MAX_FUNDS} funds per statement.` };
  const checked: CasFund[] = [];
  for (const [index, row] of funds.entries()) {
    const label = `Fund ${index + 1}`;
    if (!row || typeof row !== "object" || Array.isArray(row)) return { error: `${label} isn't a fund row.` };
    const rowKeys = Object.keys(row).sort();
    if (rowKeys.join() !== [...CAS_FIELDS].sort().join()) return { error: `${label} must have exactly ${CAS_FIELDS.join(", ")}.` };
    const fund = row as Record<(typeof CAS_FIELDS)[number], unknown>;
    if (typeof fund.isin !== "string" || !ISIN_PATTERN.test(fund.isin)) return { error: `${label} has no valid ISIN.` };
    if (typeof fund.name !== "string" || !fund.name.trim() || fund.name.length > 200) return { error: `${label} needs a scheme name of up to 200 characters.` };
    if (typeof fund.folio !== "string" || fund.folio.length > 40 || !/^[A-Za-z0-9/ -]*$/.test(fund.folio)) return { error: `${label} has an unreadable folio number.` };
    for (const field of ["units", "invested", "current"] as const) {
      const value = fund[field];
      if (typeof value !== "number" || !Number.isFinite(value) || value < 0) return { error: `${label}'s ${field} must be a number of zero or more.` };
    }
    if ((fund.units as number) <= 0) return { error: `${label} has no units.` };
    checked.push({ isin: fund.isin, name: fund.name.trim(), folio: normalizeFolio(fund.folio), units: fund.units as number, invested: fund.invested as number, current: fund.current as number });
  }
  return { funds: checked };
}
