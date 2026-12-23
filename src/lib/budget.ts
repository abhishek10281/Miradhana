/**
 * Monthly budget tracker (Budget): pure calculations, no React and
 * no database. Unit-tested in scripts/test-budget.ts.
 *
 * A month starts from the salary credit. Recurring items (rent, utilities,
 * the card bill) carry into every month with an amount and a due day; extras
 * belong to one month. Statement transactions are categorised, matched to the
 * recurring items they pay, and summed into spent, saved and left.
 */
import { SPEND_CATS, categorise, dateOf, parseAmount, statementColumns, type SpendCat } from "./insights";

// ---------------------------------------------------------------- types

/** Categories the budget adds to the spending ones: fixed monthly costs, household help, the card bill, savings and money moving. */
const BUDGET_ONLY_CATEGORIES = ["Home loan", "Family", "Insurance", "Subscriptions", "Household", "Card bill", "Investments", "Transfers", "Income"] as const;
/** Every category a budget transaction or item can have. */
export const BUDGET_CATEGORIES = [...SPEND_CATS, ...BUDGET_ONLY_CATEGORIES] as const;
/** A budget category: the spending categories plus home loan EMI, family (parents), insurance, subscriptions, household help, card bill, investments, transfers and income. */
export type BudgetCategory = SpendCat | (typeof BUDGET_ONLY_CATEGORIES)[number];

/** Which statement a transaction came from. */
export type Account = "bank" | "card";
/** Money out of the account (a debit or a card purchase) or into it (a credit, refund or card payment). */
export type Direction = "out" | "in";

/** One amount of a recurring item, in force from a month onward. */
export interface ItemAmount {
  fromMonth: string;
  amount: number;
}

/** A recurring item carried into every month while it runs (Rent, Cook, Credit card bill...), or a group of them (Home, Utilities). */
export interface BudgetItem {
  id: string;
  name: string;
  /** set for sub-items, e.g. Cook under Utilities */
  parentId: string | null;
  /** a group heading (Home, Utilities): holds items, has no amount of its own. An item with sub-items is a group too. */
  isGroup: boolean;
  category: BudgetCategory;
  /** day of the month it's due, 1–31 */
  dueDay: number | null;
  /** comma-separated words that identify its payment in a statement, e.g. "landlord, rent" */
  payee: string | null;
  /** first month it applies ("YYYY-MM") */
  startsMonth: string;
  /** last month it applies; null while it runs */
  stopsMonth: string | null;
  position: number;
  amounts: ItemAmount[];
}

/** Something unusual that belongs to one month only (a gift, a repair). */
export interface BudgetExtra {
  id: string;
  month: string;
  name: string;
  category: BudgetCategory;
  amount: number;
}

/** What the person set by hand for one month. */
export interface BudgetMonth {
  month: string;
  /** salary entered by hand; null = use the one found in the statement */
  salary: number | null;
  /** balance the month started with, entered by hand; null = work it out from the statement */
  openingBalance: number | null;
  /** ids of items and extras ticked off by hand (paid in cash, or from another account) */
  paidByHand: string[];
}

/** One statement line, as stored. */
export interface BudgetTransaction {
  /** stable key, so importing the same statement twice adds nothing */
  key: string;
  account: Account;
  /** YYYY-MM-DD */
  date: string;
  description: string;
  merchant: string;
  /** always positive; `direction` says which way it went */
  amount: number;
  direction: Direction;
  category: BudgetCategory;
  /** set by hand when the person ties a transaction to a recurring item */
  itemId: string | null;
  /** running balance after this line, when the statement has one */
  balance: number | null;
  /** line number in the statement, to order lines on the same day */
  sequence: number;
}

/** A category correction the person saved: any description containing `pattern` gets `category`. */
export interface CategoryRule {
  pattern: string;
  category: BudgetCategory;
}

// ---------------------------------------------------------------- months

/** True for a "YYYY-MM" month key. */
export const isMonth = (text: unknown): text is string => typeof text === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(text);

/** "YYYY-MM" of a date (local calendar). */
export const monthKey = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;

/** The month `delta` months after (or before, when negative) a "YYYY-MM" month. */
export function addMonths(month: string, delta: number): string {
  const [year, monthNumber] = month.split("-").map(Number);
  const total = year * 12 + (monthNumber - 1) + delta;
  return `${Math.floor(total / 12)}-${String((total % 12) + 1).padStart(2, "0")}`;
}

/** Days in a "YYYY-MM" month. */
const daysIn = (month: string) => {
  const [year, monthNumber] = month.split("-").map(Number);
  return new Date(year, monthNumber, 0).getDate();
};

const roundRupees = (amount: number) => Math.round(amount * 100) / 100;

// ---------------------------------------------------------------- recurring items

/** One starter item: [id, name, category, due day, payee words, group id]. A null category marks a group. */
type StarterRow = [string, string, BudgetCategory | null, number | null, string | null, string | null];

/**
 * The fixed monthly costs a budget starts with, grouped as finely as is
 * useful. Amounts start empty; the person fills in what applies and deletes
 * the rest. Ids are fixed so adding the starter list twice adds nothing.
 */
const STARTER_ROWS: StarterRow[] = [
  ["home", "Home", null, null, null, null],
  ["rent", "Rent", "Rent", 5, "rent", "home"],
  ["home-loan", "Home loan EMI", "Home loan", 5, "home loan, housing loan, hl emi", "home"],
  ["maintenance", "Maintenance", "Rent", 10, "maintenance, society, mygate", "home"],
  ["family", "Family", null, null, null, null],
  ["parents", "Parents", "Family", 1, null, "family"],
  ["utilities", "Utilities", null, null, null, null],
  ["cook", "Cook", "Household", 1, "cook", "utilities"],
  ["wifi", "Wi-Fi", "Bills", 10, "airtel, act fibernet, jiofiber, broadband", "utilities"],
  ["electricity", "Electricity", "Bills", 15, "bescom, electricity, kseb, tata power, adani", "utilities"],
  ["gas", "Gas", "Bills", 20, "indane, bharat gas, hp gas, gas bill", "utilities"],
  ["water", "Water", "Bills", 20, "bwssb, water bill", "utilities"],
  ["mobile", "Mobile", "Bills", 25, "postpaid, recharge, jio mobile, vodafone", "utilities"],
  ["subscriptions", "Subscriptions", null, null, null, null],
  ["streaming", "Streaming", "Subscriptions", null, "netflix, hotstar, prime video, spotify, youtube premium", "subscriptions"],
  ["gym", "Gym", "Subscriptions", null, "gym, cult.fit, cultfit", "subscriptions"],
  ["insurance", "Insurance", null, null, null, null],
  ["health-insurance", "Health insurance", "Insurance", null, "health insurance, star health, niva bupa, care health", "insurance"],
  ["term-insurance", "Term insurance", "Insurance", null, "term insurance, life insurance, lic premium", "insurance"],
  ["card-bill", "Credit card bill", "Card bill", 20, "credit card, card payment, cc payment", null],
];

/**
 * The items every budget starts with: Home (Rent, Home loan EMI,
 * Maintenance), Family (Parents), Utilities (Cook, Wi-Fi, Electricity, Gas,
 * Water, Mobile), Subscriptions, Insurance and the Credit card bill.
 * Amounts start at zero for the person to fill in.
 */
export function defaultItems(month: string): BudgetItem[] {
  return STARTER_ROWS.map(([id, name, category, dueDay, payee, parentId], position) => ({
    id,
    name,
    parentId,
    isGroup: category === null,
    category: category ?? "Bills",
    dueDay,
    payee,
    startsMonth: month,
    stopsMonth: null,
    position,
    amounts: [],
  }));
}

/** Lower-case letters and digits only, so "Wi-Fi" and "wifi" count as the same name. */
const sameName = (name: string) => name.toLowerCase().replace(/[^a-z0-9]/g, "");

/** What adding the starter list to someone's existing items would change. */
export interface StarterPlan {
  /** starter items they don't have yet (by id or name), placed after their own */
  add: BudgetItem[];
  /** their own items that move under a starter group (a lone Rent goes under Home) */
  move: { id: string; parentId: string }[];
  /** their own items that become group headings (an existing Utilities) */
  markGroups: string[];
}

/**
 * Fills in the starter items someone doesn't have yet without touching what
 * they set up: an item counts as present when its id or its name matches.
 * A starter group they already have keeps its id, and the new starter items
 * go under it. Their own top-level item with a starter item's name (Rent)
 * moves under that starter group (Home). Deleted starter items come back
 * only when this is run again.
 */
export function starterPlan(items: BudgetItem[], month: string): StarterPlan {
  const byId = new Map(items.map((item) => [item.id, item]));
  const byName = new Map(items.map((item) => [sameName(item.name), item]));
  const hasChildren = (id: string) => items.some((item) => item.parentId === id);
  const nextPosition = items.reduce((highest, item) => Math.max(highest, item.position), -1) + 1;
  /** starter id → the id it ends up with (their own when they have it) */
  const resolved = new Map<string, string>();
  const plan: StarterPlan = { add: [], move: [], markGroups: [] };
  for (const starter of defaultItems(month)) {
    const parentId = starter.parentId ? (resolved.get(starter.parentId) ?? starter.parentId) : null;
    const existing = byId.get(starter.id) ?? byName.get(sameName(starter.name));
    if (existing) {
      resolved.set(starter.id, existing.id);
      if (starter.isGroup && !existing.isGroup && !existing.parentId) plan.markGroups.push(existing.id);
      if (parentId && !existing.parentId && !existing.isGroup && !hasChildren(existing.id) && existing.id !== parentId) plan.move.push({ id: existing.id, parentId });
      continue;
    }
    resolved.set(starter.id, starter.id);
    plan.add.push({ ...starter, parentId, position: nextPosition + plan.add.length });
  }
  return plan;
}

/** True when a recurring item applies in a month (started, not stopped). */
const itemRuns = (item: BudgetItem, month: string) => item.startsMonth <= month && (!item.stopsMonth || month <= item.stopsMonth);

/** The item's amount in a month: the latest change made from that month or earlier, else 0. */
export function amountFor(item: BudgetItem, month: string): number {
  const inForce = item.amounts.filter((change) => change.fromMonth <= month).sort((left, right) => left.fromMonth.localeCompare(right.fromMonth));
  return inForce.length ? inForce[inForce.length - 1].amount : 0;
}

/**
 * Amount changes after setting a new amount from a month onward: replaces a
 * change in that same month and keeps earlier months as they were. Later
 * changes are dropped, so the new amount really holds "from this month on".
 */
export function withAmountFrom(amounts: ItemAmount[], fromMonth: string, amount: number): ItemAmount[] {
  return [...amounts.filter((change) => change.fromMonth < fromMonth), { fromMonth, amount }];
}

// ---------------------------------------------------------------- fixed salary

/** The monthly salary from a month onward, until the next change (a hike). */
export interface SalarySetting {
  fromMonth: string;
  amount: number;
  /** day of the month it's usually credited, 1–31 */
  creditDay: number | null;
}

/** The salary setting in force in a month: the latest one from that month or earlier, else null. */
export function salaryFor(settings: SalarySetting[], month: string): SalarySetting | null {
  const inForce = settings.filter((setting) => setting.fromMonth <= month).sort((left, right) => left.fromMonth.localeCompare(right.fromMonth));
  return inForce[inForce.length - 1] ?? null;
}

/** The next salary change after a month, if one is set. */
export function nextSalaryChange(settings: SalarySetting[], month: string): SalarySetting | null {
  return settings.filter((setting) => setting.fromMonth > month).sort((left, right) => left.fromMonth.localeCompare(right.fromMonth))[0] ?? null;
}

/**
 * Salary settings after setting a salary from a month onward: earlier months
 * keep theirs, a setting in that same month is replaced, and later ones stay
 * (a hike already planned for April still happens).
 */
export function withSalaryFrom(settings: SalarySetting[], setting: SalarySetting): SalarySetting[] {
  return [...settings.filter((existing) => existing.fromMonth !== setting.fromMonth), setting].sort((left, right) => left.fromMonth.localeCompare(right.fromMonth));
}

// ---------------------------------------------------------------- categories and merchants

const BUDGET_RULES: [BudgetCategory, RegExp][] = [
  ["Investments", /\bsip\b|mutual ?fund|zerodha|groww|indmoney|\bcoin\b|bse ?star|indian clearing|\biccl\b|kfintech|\bcams\b|\bnps\b|\bppf\b|\bmf\b/i],
  ["Card bill", /credit ?card|card ?payment|cc ?payment|\bcred\b|card bill|payment received|thank you/i],
  ["Transfers", /\bself\b|own account|sweep|fd booking|fixed deposit|\brd\b instal/i],
  ["Household", /\bcook\b|\bmaid\b|house ?help|domestic help/i],
  ["Rent", /\brent\b|\brental\b|nobroker/i],
  ["Home loan", /home ?loan|housing ?loan|\bhl ?emi\b/i],
  ["Insurance", /insurance|\blic\b|policybazaar|star health|niva bupa|icici lombard|hdfc ergo/i],
  ["Subscriptions", /netflix|spotify|hotstar|prime video|youtube premium|apple\.com\/bill|google play/i],
];
const INCOME = /salary|\bsal\b|payroll/i;

const longestFirst = (rules: CategoryRule[]) => [...rules].sort((left, right) => right.pattern.length - left.pattern.length);

/**
 * Category for a statement line. The person's own rules win (longest pattern
 * first); then salary for money in, investments (SIPs count as savings), card
 * bill payments, transfers to self, household help and rent; then the
 * spending keyword rules shared with Spending.
 */
export function categoriseTransaction(description: string, direction: Direction, rules: CategoryRule[] = []): BudgetCategory {
  const lower = description.toLowerCase();
  const own = longestFirst(rules).find((rule) => rule.pattern && lower.includes(rule.pattern.toLowerCase()));
  if (own) return own.category;
  if (direction === "in" && INCOME.test(description)) return "Income";
  const builtIn = BUDGET_RULES.find(([, pattern]) => pattern.test(description));
  if (builtIn) return builtIn[0];
  return categorise(description);
}

const NOISE = new Set(["UPI", "DR", "CR", "P2A", "P2M", "NEFT", "IMPS", "RTGS", "ACH", "NACH", "D", "C", "POS", "ECOM", "BIL", "BILLPAY", "ONL", "INB", "MB", "TO", "FROM", "TRANSFER", "PAYMENT", "PAY", "TXN", "REF", "ATD", "ATM", "VPS", "IPS", "PCD", "SI", "INR", "IN", "IND", "INDIA"]);
/** Words dropped inside a part: country and currency tails, transfer markers. */
const WORD_NOISE = new Set(["IN", "IND", "INDIA", "INR", "DR", "CR", "UPI", "POS", "ECOM", "NEFT", "IMPS", "RTGS", "ACH", "NACH", "D", "C"]);
const titleCase = (text: string) => text.toLowerCase().replace(/(^|\s)\S/g, (letter) => letter.toUpperCase());

/**
 * A short, stable merchant or payee name from a statement description:
 * "UPI/DR/412345678901/SWIGGY/YESB/swiggy@ybl/Pay" → "Swiggy",
 * "NEFT CR-HDFC0000123-ACME TECH PVT LTD-SALARY" → "Acme Tech Pvt Ltd",
 * "AMAZON PAY INDIA*1234 BANGALORE IN" → "Amazon Pay".
 */
export function merchantOf(description: string): string {
  const parts = description
    .toUpperCase()
    .replace(/\*.*$/, "")
    .split(/[/|:]|\s-\s?|-(?=\S)|\s{2,}/)
    .map((part) => part.trim())
    .filter((part) => part && !part.includes("@") && !/^[A-Z]{4}0[A-Z0-9]{6}$/.test(part) && /[A-Z]{2}/.test(part) && !NOISE.has(part))
    .map((part) =>
      part
        .replace(/[^A-Z0-9&' .]/g, " ")
        .split(/\s+/)
        .filter((word) => word && !/\d/.test(word) && !WORD_NOISE.has(word.replace(/\./g, "")))
        .join(" "),
    )
    .filter((part) => /[A-Z]{2}/.test(part) && !/^[A-Z]{4}$/.test(part));
  const name = parts[0] ?? description.trim();
  return titleCase(name.split(/\s+/).slice(0, 4).join(" ")).slice(0, 60) || "Unknown";
}

/** Short hash (53-bit, base 36) used to build transaction keys. */
function hashText(text: string): string {
  let first = 0xdeadbeef;
  let second = 0x41c6ce57;
  for (let position = 0; position < text.length; position++) {
    const code = text.charCodeAt(position);
    first = Math.imul(first ^ code, 2654435761);
    second = Math.imul(second ^ code, 1597334677);
  }
  first = Math.imul(first ^ (first >>> 16), 2246822507) ^ Math.imul(second ^ (second >>> 13), 3266489909);
  second = Math.imul(second ^ (second >>> 16), 2246822507) ^ Math.imul(first ^ (first >>> 13), 3266489909);
  return (4294967296 * (2097151 & second) + (first >>> 0)).toString(36);
}

/**
 * Stable key for a statement line: the same line in the same statement gives
 * the same key, so re-importing a file (or an overlapping one) adds nothing.
 * `occurrence` tells apart identical lines on the same day.
 */
export function transactionKey(account: Account, date: string, amount: number, direction: Direction, description: string, occurrence = 0): string {
  const normalised = description.toLowerCase().replace(/\s+/g, " ").trim();
  return `${account}-${date}-${hashText(`${direction}|${Math.round(amount * 100)}|${normalised}|${occurrence}`)}`;
}

// ---------------------------------------------------------------- statement import

/** What reading a statement found: its transactions and how many lines were left out. */
export interface ParsedStatement {
  transactions: BudgetTransaction[];
  skipped: number;
  error?: string;
}

/**
 * Bank statement or card bill rows (from a CSV or an Excel sheet) →
 * transactions with direction, merchant and category. Handles Debit/Credit
 * (Withdrawal/Deposit) columns, one Amount column with Dr/Cr, and a running
 * balance. Lines without a readable date or amount are skipped and counted.
 */
export function parseStatement(rows: string[][], account: Account, rules: CategoryRule[] = []): ParsedStatement {
  const columns = statementColumns(rows);
  if (!columns || columns.date < 0) return { transactions: [], skipped: 0, error: "Couldn't find Date and Amount columns in this file." };
  const transactions: BudgetTransaction[] = [];
  const seen = new Map<string, number>();
  let skipped = 0;
  rows.slice(columns.headerIndex + 1).forEach((row, lineIndex) => {
    const date = dateOf(row[columns.date] ?? "");
    const description = (columns.description >= 0 ? (row[columns.description] ?? "") : row.filter((_, column) => column !== columns.date).join(" ")).replace(/\s+/g, " ").trim();
    let amount = NaN;
    let direction: Direction = "out";
    if (columns.debit >= 0 || columns.credit >= 0) {
      const debit = columns.debit >= 0 ? parseAmount(row[columns.debit] ?? "") : NaN;
      const credit = columns.credit >= 0 ? parseAmount(row[columns.credit] ?? "") : NaN;
      if (Number.isFinite(debit) && debit !== 0) amount = Math.abs(debit);
      else if (Number.isFinite(credit) && credit !== 0) {
        amount = Math.abs(credit);
        direction = "in";
      } else if (columns.amount >= 0) amount = parseAmount(row[columns.amount] ?? "");
    } else if (columns.amount >= 0) {
      const raw = (row[columns.amount] ?? "").trim();
      const parsed = parseAmount(raw);
      const type = columns.type >= 0 ? (row[columns.type] ?? "").trim().toLowerCase() : "";
      const isCredit = /^c/.test(type) || /cr$/i.test(raw) || (account === "card" && parsed < 0);
      const isDebit = /^d/.test(type) || /dr$/i.test(raw);
      amount = Math.abs(parsed);
      // One signed column: a bank statement shows money out as minus, a card bill shows purchases as plus.
      direction = isCredit ? "in" : isDebit ? "out" : account === "bank" ? (parsed < 0 ? "out" : "in") : "out";
    }
    if (!date || !Number.isFinite(amount) || amount <= 0 || amount >= 1e9) {
      skipped++;
      return;
    }
    const balanceValue = columns.balance >= 0 ? parseAmount(row[columns.balance] ?? "") : NaN;
    const rounded = roundRupees(amount);
    const signature = `${date}|${direction}|${rounded}|${description.toLowerCase()}`;
    const occurrence = seen.get(signature) ?? 0;
    seen.set(signature, occurrence + 1);
    transactions.push({
      key: transactionKey(account, date, rounded, direction, description, occurrence),
      account,
      date,
      description: description.slice(0, 300),
      merchant: merchantOf(description),
      amount: rounded,
      direction,
      category: categoriseTransaction(description, direction, rules),
      itemId: null,
      balance: Number.isFinite(balanceValue) ? roundRupees(balanceValue) : null,
      sequence: lineIndex,
    });
  });
  return { transactions, skipped };
}

// ---------------------------------------------------------------- one month

const inMonth = (transaction: BudgetTransaction, month: string) => transaction.date.startsWith(month);

/** The salary credit found in a month's bank statement: the largest credit categorised as Income. */
export function detectSalary(transactions: BudgetTransaction[], month: string): BudgetTransaction | null {
  const credits = transactions.filter((transaction) => inMonth(transaction, month) && transaction.account === "bank" && transaction.direction === "in" && transaction.category === "Income");
  return credits.sort((left, right) => right.amount - left.amount)[0] ?? null;
}

/** Balance the month started with, from the first bank line that carries a running balance (balance before that line). */
export function openingBalanceFrom(transactions: BudgetTransaction[], month: string): number | null {
  const first = transactions
    .filter((transaction) => inMonth(transaction, month) && transaction.account === "bank" && transaction.balance != null)
    .sort((left, right) => left.date.localeCompare(right.date) || left.sequence - right.sequence)[0];
  if (!first) return null;
  return roundRupees(first.balance! + (first.direction === "out" ? first.amount : -first.amount));
}

/** How a planned item stands in a month. */
type PlannedStatus = "paid" | "late" | "due" | "overdue" | "missed" | "upcoming" | "unset";

/** Days after the due day before a payment counts as late. */
const GRACE_DAYS = 3;

/** One recurring item (or the group heading for items with sub-items) in a month: planned against actual. */
export interface PlannedRow {
  id: string;
  name: string;
  parentId: string | null;
  isGroup: boolean;
  category: BudgetCategory;
  dueDay: number | null;
  planned: number;
  actual: number;
  status: PlannedStatus;
  paidOn: string | null;
  byHand: boolean;
  transactionKey: string | null;
  /** paid amount differs from planned by more than 10% */
  amountDiffers: boolean;
  /** planned as a share of the month's salary (0–1), null without a salary */
  shareOfSalary: number | null;
}

const payeeWords = (payee: string | null) =>
  (payee ?? "")
    .split(",")
    .map((word) => word.trim().toLowerCase())
    .filter(Boolean);

/**
 * Ticks off each recurring item that runs in the month against the month's
 * money-out transactions: one tied to it by hand first, then one whose
 * description contains a payee word (closest amount), then one with the same
 * amount (within 1%) and category. Each transaction pays at most one item.
 * Unpaid items are due, overdue (past the due day plus GRACE_DAYS), missed
 * (in a past month) or upcoming (in a future month).
 */
export function matchPlanned(items: BudgetItem[], month: string, transactions: BudgetTransaction[], monthRow: BudgetMonth | null, today: Date, salary: number | null = null): PlannedRow[] {
  const running = items.filter((item) => itemRuns(item, month)).sort((left, right) => left.position - right.position);
  const parentIds = new Set([...running.filter((item) => item.parentId).map((item) => item.parentId!), ...running.filter((item) => item.isGroup).map((item) => item.id)]);
  const leaves = running.filter((item) => !parentIds.has(item.id));
  const outgoing = transactions.filter((transaction) => inMonth(transaction, month) && transaction.direction === "out");
  const used = new Set<string>();
  const currentMonth = monthKey(today);
  const share = (amount: number) => (salary && salary > 0 ? amount / salary : null);
  const leafRows = new Map<string, PlannedRow>();

  const byDueDay = [...leaves].sort((left, right) => (left.dueDay ?? 99) - (right.dueDay ?? 99));
  // Items tied by hand claim their transactions before any automatic matching.
  for (const item of byDueDay) {
    const tied = outgoing.find((transaction) => transaction.itemId === item.id && !used.has(transaction.key));
    if (tied) used.add(tied.key);
  }
  for (const item of byDueDay) {
    const planned = amountFor(item, month);
    let match = outgoing.find((transaction) => transaction.itemId === item.id);
    if (!match) {
      const words = payeeWords(item.payee);
      const free = outgoing.filter((transaction) => !used.has(transaction.key) && !transaction.itemId);
      const byPayee = words.length ? free.filter((transaction) => words.some((word) => transaction.description.toLowerCase().includes(word))) : [];
      const byAmount = planned > 0 ? free.filter((transaction) => Math.abs(transaction.amount - planned) <= Math.max(1, planned * 0.01) && transaction.category === item.category) : [];
      const candidates = byPayee.length ? byPayee : byAmount;
      match = [...candidates].sort((left, right) => Math.abs(left.amount - planned) - Math.abs(right.amount - planned) || left.date.localeCompare(right.date))[0];
      if (match) used.add(match.key);
    }
    const byHand = !match && (monthRow?.paidByHand ?? []).includes(item.id);
    let status: PlannedStatus;
    if (match) {
      const day = Number(match.date.slice(8, 10));
      status = item.dueDay && day > item.dueDay + GRACE_DAYS ? "late" : "paid";
    } else if (byHand) status = "paid";
    else if (planned <= 0) status = "unset";
    else if (month < currentMonth) status = "missed";
    else if (month > currentMonth) status = "upcoming";
    else status = item.dueDay && today.getDate() > Math.min(item.dueDay, daysIn(month)) + GRACE_DAYS ? "overdue" : "due";
    const actual = match ? match.amount : byHand ? planned : 0;
    leafRows.set(item.id, {
      id: item.id,
      name: item.name,
      parentId: item.parentId,
      isGroup: false,
      category: item.category,
      dueDay: item.dueDay,
      planned,
      actual,
      status,
      paidOn: match?.date ?? null,
      byHand,
      transactionKey: match?.key ?? null,
      amountDiffers: Boolean(match && planned > 0 && Math.abs(match.amount - planned) / planned > 0.1),
      shareOfSalary: share(planned),
    });
  }

  const rows: PlannedRow[] = [];
  for (const item of running) {
    if (item.parentId && parentIds.has(item.parentId) && running.some((parent) => parent.id === item.parentId)) continue;
    if (parentIds.has(item.id)) {
      const children = running.filter((child) => child.parentId === item.id).map((child) => leafRows.get(child.id)!);
      if (!children.length) continue;
      const planned = children.reduce((total, child) => total + child.planned, 0);
      const statuses = children.map((child) => child.status);
      const groupStatus: PlannedStatus = statuses.every((status) => status === "paid" || status === "unset")
        ? statuses.every((status) => status === "unset")
          ? "unset"
          : "paid"
        : (["missed", "overdue", "late", "due", "upcoming"] as PlannedStatus[]).find((status) => statuses.includes(status))!;
      rows.push({
        id: item.id,
        name: item.name,
        parentId: null,
        isGroup: true,
        category: item.category,
        dueDay: null,
        planned,
        actual: children.reduce((total, child) => total + child.actual, 0),
        status: groupStatus,
        paidOn: null,
        byHand: false,
        transactionKey: null,
        amountDiffers: children.some((child) => child.amountDiffers),
        shareOfSalary: share(planned),
      });
      rows.push(...children);
    } else rows.push(leafRows.get(item.id)!);
  }
  return rows;
}

/** Spent, saved and spending per category for one month. */
export interface MonthTotals {
  spent: number;
  saved: number;
  byCategory: Partial<Record<BudgetCategory, number>>;
  /** card purchases are in for this month, so card bill payments count as moving money, not spending */
  cardDetail: boolean;
  transactions: number;
}

/**
 * Where a month's money went. Investments (SIPs) count as saved, not spent;
 * salary and transfers to self are left out. When the month has card
 * purchases imported, paying the card bill is just moving money (the
 * purchases are the spending); without them the bill payment counts as
 * spending under "Card bill". Card refunds reduce their category. Items and
 * extras ticked off by hand with no transaction (cash) count at their planned
 * amount.
 */
export function monthTotals(transactions: BudgetTransaction[], month: string, paidInCash: { category: BudgetCategory; amount: number }[] = []): MonthTotals {
  const lines = transactions.filter((transaction) => inMonth(transaction, month));
  const cardDetail = lines.some((transaction) => transaction.account === "card" && transaction.direction === "out" && transaction.category !== "Card bill");
  const byCategory: Partial<Record<BudgetCategory, number>> = {};
  let saved = 0;
  const add = (category: BudgetCategory, amount: number) => {
    byCategory[category] = (byCategory[category] ?? 0) + amount;
  };
  for (const line of lines) {
    if (line.category === "Income" || line.category === "Transfers") continue;
    if (line.category === "Investments") {
      if (line.direction === "out") saved += line.amount;
      continue;
    }
    if (line.category === "Card bill") {
      if (line.account === "bank" && line.direction === "out" && !cardDetail) add("Card bill", line.amount);
      continue;
    }
    if (line.direction === "out") add(line.category, line.amount);
    else if (line.account === "card") add(line.category, -line.amount);
  }
  for (const cash of paidInCash) add(cash.category, cash.amount);
  for (const category of Object.keys(byCategory) as BudgetCategory[]) {
    byCategory[category] = roundRupees(Math.max(0, byCategory[category]!));
    if (!byCategory[category]) delete byCategory[category];
  }
  const spent = roundRupees(Object.values(byCategory).reduce((total, amount) => total + (amount ?? 0), 0));
  return { spent, saved: roundRupees(saved), byCategory, cardDetail, transactions: lines.length };
}

/** Everything the person keeps for the budget, as loaded from the database. */
export interface BudgetData {
  items: BudgetItem[];
  extras: BudgetExtra[];
  months: BudgetMonth[];
  transactions: BudgetTransaction[];
  rules: CategoryRule[];
  /** the fixed monthly salary and its changes; empty without migration 0008 */
  salaries: SalarySetting[];
}

/** One extra in a month, with whether it's been paid. */
export interface ExtraRow extends BudgetExtra {
  paid: boolean;
  shareOfSalary: number | null;
}

/** A month's headline: salary, spent, saved, left and what's still due. */
export interface MonthSummary {
  month: string;
  /** the month's salary: entered for this month only ("manual"), the fixed salary ("fixed"), or the credit found in the statement ("statement") */
  salary: { amount: number; source: "manual" | "fixed" | "statement"; on: string | null; from: string | null } | null;
  /** the salary credit found in the month's bank statement, whatever the salary above is based on */
  salaryCredit: { amount: number; on: string; from: string } | null;
  openingBalance: { amount: number; source: "manual" | "statement" } | null;
  planned: PlannedRow[];
  extras: ExtraRow[];
  plannedTotal: number;
  extrasTotal: number;
  spent: number;
  saved: number;
  /** salary − spent − saved; null without a salary */
  left: number | null;
  /** planned items and extras not paid yet */
  stillDue: number;
  byCategory: { category: BudgetCategory; amount: number; shareOfSalary: number | null; lastMonth: number; average: number }[];
  /** spent as a share of salary (0–1) */
  spentShare: number | null;
  savedShare: number | null;
  cardDetail: boolean;
  transactions: number;
  /** spent and its share of salary last month, when last month has data */
  lastMonth: { month: string; spent: number; spentShare: number | null } | null;
  /** average over the previous three months that have data */
  threeMonthAverage: { months: number; spent: number; spentShare: number | null } | null;
}

const monthHasData = (data: BudgetData, month: string) => data.transactions.some((transaction) => inMonth(transaction, month)) || data.months.some((row) => row.month === month && (row.salary != null || row.paidByHand.length > 0));

/** Salary, planned rows, extras and totals for one month, without comparisons. */
function monthCore(data: BudgetData, month: string, today: Date) {
  const monthRow = data.months.find((row) => row.month === month) ?? null;
  const detected = detectSalary(data.transactions, month);
  const fixed = salaryFor(data.salaries, month);
  // This month's own figure wins, then the fixed salary, then the credit found in the statement.
  const salary: MonthSummary["salary"] =
    monthRow?.salary != null
      ? { amount: monthRow.salary, source: "manual", on: null, from: null }
      : fixed
        ? { amount: fixed.amount, source: "fixed", on: detected?.date ?? null, from: detected?.merchant ?? null }
        : detected
          ? { amount: detected.amount, source: "statement", on: detected.date, from: detected.merchant }
          : null;
  const salaryAmount = salary?.amount ?? null;
  const share = (amount: number) => (salaryAmount && salaryAmount > 0 ? amount / salaryAmount : null);
  const planned = matchPlanned(data.items, month, data.transactions, monthRow, today, salaryAmount);
  const extras: ExtraRow[] = data.extras.filter((extra) => extra.month === month).map((extra) => ({ ...extra, paid: (monthRow?.paidByHand ?? []).includes(extra.id), shareOfSalary: share(extra.amount) }));
  const paidInCash = [
    ...planned.filter((row) => !row.isGroup && row.byHand).map((row) => ({ category: row.category, amount: row.planned })),
    ...extras.filter((extra) => extra.paid).map((extra) => ({ category: extra.category, amount: extra.amount })),
  ];
  const totals = monthTotals(data.transactions, month, paidInCash);
  return { monthRow, salary, salaryAmount, share, planned, extras, totals, detected };
}

/**
 * The full picture for one month: salary baseline (entered by hand, or the
 * salary credit found in the statement), opening balance, planned against
 * actual, extras, spent, saved, left, still due, and each category as a share
 * of salary against last month and the average of the previous three months
 * that have data.
 */
export function summariseMonth(data: BudgetData, month: string, today: Date): MonthSummary {
  const core = monthCore(data, month, today);
  const openingManual = core.monthRow?.openingBalance;
  const openingFound = openingBalanceFrom(data.transactions, month);
  const previous = [1, 2, 3].map((back) => addMonths(month, -back)).filter((earlier) => monthHasData(data, earlier));
  const previousCores = previous.map((earlier) => ({ month: earlier, core: monthCore(data, earlier, today) }));
  const lastMonthKey = addMonths(month, -1);
  const lastCore = previousCores.find((entry) => entry.month === lastMonthKey)?.core;
  const shareOf = (amount: number, salary: number | null) => (salary && salary > 0 ? amount / salary : null);
  const averageSpent = previousCores.length ? previousCores.reduce((total, entry) => total + entry.core.totals.spent, 0) / previousCores.length : 0;
  const sharesWithSalary = previousCores.map((entry) => shareOf(entry.core.totals.spent, entry.core.salaryAmount)).filter((value): value is number => value != null);
  const categories = new Set<BudgetCategory>([...(Object.keys(core.totals.byCategory) as BudgetCategory[]), ...previousCores.flatMap((entry) => Object.keys(entry.core.totals.byCategory) as BudgetCategory[])]);
  const byCategory = [...categories]
    .map((category) => {
      const amount = core.totals.byCategory[category] ?? 0;
      return {
        category,
        amount,
        shareOfSalary: core.share(amount),
        lastMonth: lastCore?.totals.byCategory[category] ?? 0,
        average: previousCores.length ? roundRupees(previousCores.reduce((total, entry) => total + (entry.core.totals.byCategory[category] ?? 0), 0) / previousCores.length) : 0,
      };
    })
    .sort((left, right) => right.amount - left.amount || right.average - left.average);
  const plannedTotal = core.planned.filter((row) => !row.isGroup).reduce((total, row) => total + row.planned, 0);
  const extrasTotal = core.extras.reduce((total, extra) => total + extra.amount, 0);
  const unpaid = (status: PlannedStatus) => status === "due" || status === "overdue" || status === "upcoming" || status === "missed";
  const stillDue = core.planned.filter((row) => !row.isGroup && unpaid(row.status)).reduce((total, row) => total + row.planned, 0) + core.extras.filter((extra) => !extra.paid).reduce((total, extra) => total + extra.amount, 0);
  return {
    month,
    salary: core.salary,
    salaryCredit: core.detected ? { amount: core.detected.amount, on: core.detected.date, from: core.detected.merchant } : null,
    openingBalance: openingManual != null ? { amount: openingManual, source: "manual" } : openingFound != null ? { amount: openingFound, source: "statement" } : null,
    planned: core.planned,
    extras: core.extras,
    plannedTotal: roundRupees(plannedTotal),
    extrasTotal: roundRupees(extrasTotal),
    spent: core.totals.spent,
    saved: core.totals.saved,
    left: core.salaryAmount != null ? roundRupees(core.salaryAmount - core.totals.spent - core.totals.saved) : null,
    stillDue: roundRupees(stillDue),
    byCategory,
    spentShare: core.share(core.totals.spent),
    savedShare: core.share(core.totals.saved),
    cardDetail: core.totals.cardDetail,
    transactions: core.totals.transactions,
    lastMonth: lastCore ? { month: lastMonthKey, spent: lastCore.totals.spent, spentShare: shareOf(lastCore.totals.spent, lastCore.salaryAmount) } : null,
    threeMonthAverage: previousCores.length
      ? { months: previousCores.length, spent: roundRupees(averageSpent), spentShare: sharesWithSalary.length ? sharesWithSalary.reduce((total, value) => total + value, 0) / sharesWithSalary.length : null }
      : null,
  };
}

// ---------------------------------------------------------------- patterns

/** Spending by category and merchant over months, and the biggest changes against usual. */
export interface SpendingPatterns {
  months: string[];
  categories: { category: BudgetCategory; amounts: Record<string, number>; total: number }[];
  merchants: { merchant: string; amount: number; count: number; usual: number }[];
  changes: { category: BudgetCategory; amount: number; usual: number; change: number; changePct: number | null }[];
}

const SPENDING_EXCLUDED: BudgetCategory[] = ["Income", "Transfers", "Investments", "Card bill"];

/**
 * Patterns up to a month: each category's spending over the last `count`
 * months (including items paid in cash, as in the month summary), the month's
 * top merchants against their usual (average of the previous three months),
 * and the categories that moved most against usual (at least ₹500).
 */
export function spendingPatterns(data: BudgetData, month: string, today: Date, count = 6): SpendingPatterns {
  const { transactions } = data;
  const lastMonths = Array.from({ length: count }, (_, index) => addMonths(month, index - count + 1));
  // Leave out the empty months before the first one with data.
  const firstWithData = lastMonths.findIndex((key) => transactions.some((transaction) => inMonth(transaction, key)));
  const months = firstWithData < 0 ? [month] : lastMonths.slice(firstWithData);
  const totals = Object.fromEntries(months.map((key) => [key, monthCore(data, key, today).totals]));
  const categorySet = new Set<BudgetCategory>(months.flatMap((key) => Object.keys(totals[key].byCategory) as BudgetCategory[]));
  const categories = [...categorySet]
    .map((category) => {
      const amounts = Object.fromEntries(months.map((key) => [key, totals[key].byCategory[category] ?? 0]));
      return { category, amounts, total: roundRupees(Object.values(amounts).reduce((total, amount) => total + amount, 0)) };
    })
    .sort((left, right) => right.total - left.total);
  const previous = months.slice(-4, -1).filter((key) => totals[key].transactions > 0);
  const spendingLines = (key: string) => transactions.filter((transaction) => inMonth(transaction, key) && transaction.direction === "out" && !SPENDING_EXCLUDED.includes(transaction.category));
  const merchantTotals = (key: string) => {
    const byMerchant = new Map<string, { amount: number; count: number }>();
    for (const line of spendingLines(key)) {
      const entry = byMerchant.get(line.merchant) ?? { amount: 0, count: 0 };
      entry.amount += line.amount;
      entry.count++;
      byMerchant.set(line.merchant, entry);
    }
    return byMerchant;
  };
  const previousMerchants = previous.map(merchantTotals);
  const merchants = [...merchantTotals(month).entries()]
    .map(([merchant, entry]) => ({
      merchant,
      amount: roundRupees(entry.amount),
      count: entry.count,
      usual: previous.length ? roundRupees(previousMerchants.reduce((total, byMerchant) => total + (byMerchant.get(merchant)?.amount ?? 0), 0) / previous.length) : 0,
    }))
    .sort((left, right) => right.amount - left.amount)
    .slice(0, 8);
  const changes = previous.length
    ? categories
        .map(({ category, amounts }) => {
          const usual = roundRupees(previous.reduce((total, key) => total + (amounts[key] ?? 0), 0) / previous.length);
          const amount = amounts[month] ?? 0;
          return { category, amount, usual, change: roundRupees(amount - usual), changePct: usual > 0 ? (amount - usual) / usual : null };
        })
        .filter((row) => Math.abs(row.change) >= 500)
        .sort((left, right) => Math.abs(right.change) - Math.abs(left.change))
        .slice(0, 5)
    : [];
  return { months, categories, merchants, changes };
}

// ---------------------------------------------------------------- validation (API)

/**
 * True when a database error says a table or column doesn't exist (Postgres
 * "does not exist", PostgREST "Could not find ... in the schema cache") and
 * names `name`: used to keep working before a migration is applied.
 */
export const missingFromDatabase = (message: string, name: string) => message.includes(name) && /does not exist|could not find|schema cache/i.test(message);

/** True for a value that is one of the budget categories. */
export const isBudgetCategory = (value: unknown): value is BudgetCategory => typeof value === "string" && (BUDGET_CATEGORIES as readonly string[]).includes(value);

/**
 * A transaction sent by the browser, checked field by field before saving:
 * returns null for anything malformed. The category is worked out again from
 * the person's rules, so the server never trusts the browser's guess.
 */
export function cleanTransaction(raw: unknown, rules: CategoryRule[]): BudgetTransaction | null {
  if (!raw || typeof raw !== "object") return null;
  const candidate = raw as Partial<BudgetTransaction>;
  if (candidate.account !== "bank" && candidate.account !== "card") return null;
  if (candidate.direction !== "out" && candidate.direction !== "in") return null;
  if (typeof candidate.date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(candidate.date)) return null;
  if (typeof candidate.amount !== "number" || !Number.isFinite(candidate.amount) || candidate.amount <= 0 || candidate.amount >= 1e9) return null;
  if (typeof candidate.description !== "string") return null;
  const description = candidate.description.replace(/\s+/g, " ").trim().slice(0, 300);
  const amount = roundRupees(candidate.amount);
  return {
    key: typeof candidate.key === "string" && /^[a-z]+-\d{4}-\d{2}-\d{2}-[a-z0-9]{1,16}$/.test(candidate.key) ? candidate.key : transactionKey(candidate.account, candidate.date, amount, candidate.direction, description),
    account: candidate.account,
    date: candidate.date,
    description,
    merchant: merchantOf(description),
    amount,
    direction: candidate.direction,
    category: categoriseTransaction(description, candidate.direction, rules),
    itemId: null,
    balance: typeof candidate.balance === "number" && Number.isFinite(candidate.balance) ? roundRupees(candidate.balance) : null,
    sequence: typeof candidate.sequence === "number" && Number.isInteger(candidate.sequence) ? candidate.sequence : 0,
  };
}

/** Months to offer in the month picker: every month with data, plus the current one, newest first. */
export function monthsToShow(dataMonths: string[], today: Date): string[] {
  return [...new Set([monthKey(today), ...dataMonths.filter(isMonth)])].sort().reverse();
}

// ---------------------------------------------------------------- your setup (salary and fixed costs)

/** One fixed monthly cost in the setup, with its amount in the month shown. */
export interface SetupLine {
  id: string;
  name: string;
  category: BudgetCategory;
  dueDay: number | null;
  payee: string | null;
  amount: number;
  /** last month it runs, when it's been stopped */
  stopsMonth: string | null;
  /** a later month already has a different amount */
  changesLater: { fromMonth: string; amount: number } | null;
  /** false for the credit card bill: what's bought on the card is variable spending, so paying it isn't a fixed cost */
  counted: boolean;
  shareOfSalary: number | null;
}

/** A group of fixed costs (Home, Utilities) with its subtotal, or a lone item (id null) shown on its own. */
export interface SetupGroup {
  /** the group item's id; null for items not in any group */
  id: string | null;
  name: string;
  lines: SetupLine[];
  subtotal: number;
  shareOfSalary: number | null;
}

/** Salary, fixed costs and what's left for everything else, for one month. */
export interface BudgetSetup {
  month: string;
  /** the fixed salary in force this month */
  salary: SalarySetting | null;
  /** a salary change already set for a later month */
  nextSalary: SalarySetting | null;
  groups: SetupGroup[];
  /** every counted fixed cost this month */
  fixedTotal: number;
  /** fixedTotal as a share of the salary (0–1) */
  fixedShare: number | null;
  /** salary − fixed costs: what's left for variable spending and saving; null without a salary */
  leftAfterFixed: number | null;
  /** items with no amount yet */
  unset: number;
}

/**
 * The setup for a month: the fixed salary, the fixed costs running that
 * month grouped as the person grouped them (groups first, in their order,
 * then lone items), each group's subtotal, the total and salary minus the
 * total. The credit card bill is listed but not counted, since the spending
 * it pays for is variable. `salary` may be this month's own figure (an
 * override) when there's no fixed salary.
 */
export function summariseSetup(items: BudgetItem[], salaries: SalarySetting[], month: string, salaryAmount: number | null = null): BudgetSetup {
  const salary = salaryFor(salaries, month);
  const income = salaryAmount ?? salary?.amount ?? null;
  const share = (amount: number) => (income && income > 0 ? amount / income : null);
  const running = items.filter((item) => itemRuns(item, month)).sort((left, right) => left.position - right.position);
  const groupIds = new Set(running.filter((item) => item.isGroup || running.some((child) => child.parentId === item.id)).map((item) => item.id));
  const lineOf = (item: BudgetItem): SetupLine => {
    const amount = amountFor(item, month);
    const later = item.amounts.filter((change) => change.fromMonth > month).sort((left, right) => left.fromMonth.localeCompare(right.fromMonth))[0];
    return {
      id: item.id,
      name: item.name,
      category: item.category,
      dueDay: item.dueDay,
      payee: item.payee,
      amount,
      stopsMonth: item.stopsMonth,
      changesLater: later && later.amount !== amount ? later : null,
      counted: item.category !== "Card bill",
      shareOfSalary: share(amount),
    };
  };
  const groupOf = (id: string | null, name: string, lines: SetupLine[]): SetupGroup => {
    const subtotal = roundRupees(lines.filter((line) => line.counted).reduce((total, line) => total + line.amount, 0));
    return { id, name, lines, subtotal, shareOfSalary: share(subtotal) };
  };
  const groups = running.filter((item) => groupIds.has(item.id) && !item.parentId).map((group) => groupOf(group.id, group.name, running.filter((child) => child.parentId === group.id && !groupIds.has(child.id)).map(lineOf)));
  const loose = running.filter((item) => !groupIds.has(item.id) && (!item.parentId || !groupIds.has(item.parentId))).map((item) => groupOf(null, item.name, [lineOf(item)]));
  const all = [...groups, ...loose];
  const fixedTotal = roundRupees(all.reduce((total, group) => total + group.subtotal, 0));
  return {
    month,
    salary,
    nextSalary: nextSalaryChange(salaries, month),
    groups: all,
    fixedTotal,
    fixedShare: share(fixedTotal),
    leftAfterFixed: income != null ? roundRupees(income - fixedTotal) : null,
    unset: all.flatMap((group) => group.lines).filter((line) => line.amount <= 0).length,
  };
}

/** What GET /api/budget answers: one month's budget with everything the Budget tab draws. */
export interface BudgetView {
  configured: boolean;
  error?: string;
  month: string;
  months: string[];
  summary: MonthSummary;
  /** salary, fixed costs and what's left after them, for the month */
  setup: BudgetSetup;
  /** false until migration 0008_budget_setup.sql is applied: the salary is then entered month by month */
  setupReady: boolean;
  patterns: SpendingPatterns;
  transactions: BudgetTransaction[];
  items: BudgetItem[];
  salaries: SalarySetting[];
  rules: CategoryRule[];
}
