/**
 * Overview's today card and weekly review: today's numbers, the one thing
 * to do next, and a Monday-to-Sunday review of money and budget. Pure; tested
 * in scripts/test-overview.ts. Builds on the existing checks (sipChecks,
 * sipCalendar, matchPlanned, monthTotals) rather than repeating them.
 */
import { monthTotals, type BudgetTransaction, type PlannedRow } from "./budget";
import { inrFull } from "./format";
import { splitName } from "./fundInsights";
import { indiaDay } from "./snapshotChanges";
import type { SipCalendar } from "./planning";

const DAY_MS = 864e5;

/** An ISO date (YYYY-MM-DD) moved by a number of days. */
function addDays(isoDate: string, count: number): string {
  const [year, month, day] = isoDate.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day) + count * DAY_MS).toISOString().slice(0, 10);
}

/** The Monday of the week an ISO date falls in. */
function weekStartOf(isoDate: string): string {
  const [year, month, day] = isoDate.split("-").map(Number);
  const weekday = new Date(Date.UTC(year, month - 1, day)).getUTCDay();
  return addDays(isoDate, -((weekday + 6) % 7));
}

// ---------------------------------------------------------------- today card

/** A saved snapshot's totals, as `/api/finance/history` returns them. */
export interface SnapshotTotals {
  taken_at: string;
  mf_invested: number;
  mf_current: number;
  stocks_invested: number;
  stocks_current: number;
}

/** How much the gain moved since the last snapshot of an earlier day. */
export interface PortfolioChange {
  /** day of the earlier snapshot, YYYY-MM-DD (India) */
  since: string;
  /** day of the numbers shown now, YYYY-MM-DD (India) */
  asOf: string;
  /** gain now minus gain then: money put in or taken out in between doesn't count as a change */
  change: number;
  /** change as a share of what the portfolio was worth then (0-1) */
  share: number;
}

/**
 * The change in gain (worth minus money put in) between today's numbers and
 * the latest snapshot from an earlier day. With live numbers and yesterday's
 * snapshot this is today's change. Null without an earlier snapshot.
 */
export function portfolioChange(now: { invested: number; current: number; asOf: string | null }, snapshots: SnapshotTotals[], today = new Date()): PortfolioChange | null {
  if (!now.current) return null;
  const asOf = indiaDay(now.asOf ?? today);
  const earlier = snapshots.filter((snapshot) => indiaDay(snapshot.taken_at) < asOf).sort((left, right) => left.taken_at.localeCompare(right.taken_at));
  const baseline = earlier[earlier.length - 1];
  if (!baseline) return null;
  const thenCurrent = Number(baseline.mf_current) + Number(baseline.stocks_current);
  const thenInvested = Number(baseline.mf_invested) + Number(baseline.stocks_invested);
  const change = now.current - now.invested - (thenCurrent - thenInvested);
  return { since: indiaDay(baseline.taken_at), asOf, change: Math.round(change), share: thenCurrent ? change / thenCurrent : 0 };
}

/** SIPs that debit today, from the SIP calendar. */
export function sipDebitsToday(calendar: Pick<SipCalendar, "entries">, today = new Date()): { amount: number; names: string[] } {
  const todayStart = new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime();
  const debiting = calendar.entries.filter((entry) => entry.next?.getTime() === todayStart);
  return { amount: debiting.reduce((total, entry) => total + entry.amount, 0), names: debiting.map((entry) => entry.name) };
}

/** A fixed bill that needs paying soon: overdue, or unpaid and due within the next days. */
export interface BillDue {
  id: string;
  name: string;
  amount: number;
  dueDay: number | null;
  overdue: boolean;
  dueToday: boolean;
}

type PlannedForBills = Pick<PlannedRow, "id" | "name" | "isGroup" | "status" | "planned" | "dueDay">;

/** This month's fixed bills that are overdue or due from today through the next `days - 1` days, overdue first then by due day. */
export function billsDueSoon(planned: PlannedForBills[], today = new Date(), days = 7): BillDue[] {
  const todayDay = today.getDate();
  return planned
    .filter((row) => !row.isGroup && (row.status === "overdue" || (row.status === "due" && row.dueDay != null && row.dueDay <= todayDay + days - 1 && row.dueDay >= todayDay - 3)))
    .map((row) => ({ id: row.id, name: row.name, amount: row.planned, dueDay: row.dueDay, overdue: row.status === "overdue", dueToday: row.dueDay === todayDay }))
    .sort((left, right) => Number(right.overdue) - Number(left.overdue) || (left.dueDay ?? 99) - (right.dueDay ?? 99));
}

/** The one thing the today card suggests, and where to do it. */
export interface SuggestedAction {
  id: "kite-login" | "missed-sip" | "bill" | "sip-debit" | "all-clear";
  text: string;
  href: string | null;
}

/** What the suggestion rules look at. */
export interface SuggestionInputs {
  kiteExpired: boolean;
  /** where to log in to Kite (the person's own app or quick connect) */
  kiteLoginHref?: string;
  missedSips: { fund: string; gap: number }[];
  bills: BillDue[];
  sipDebits: { amount: number; names: string[] };
}

/**
 * Exactly one suggestion, the first rule that applies: Kite needs a login,
 * a missed SIP, an overdue bill or one due today, SIPs debiting today (keep
 * the money in the bank); otherwise nothing to do.
 */
export function suggestedAction(inputs: SuggestionInputs): SuggestedAction {
  if (inputs.kiteExpired) return { id: "kite-login", text: "Log in to Kite: today's session has ended, so the numbers below are from the last snapshot.", href: inputs.kiteLoginHref ?? "/settings" };
  const missed = [...inputs.missedSips].sort((left, right) => right.gap - left.gap)[0];
  if (missed) return { id: "missed-sip", text: `Check ${splitName(missed.fund).short}'s SIP: no instalment in ${missed.gap} days.`, href: "/insights?tab=sips#sipc-h" };
  const bill = inputs.bills.find((due) => due.overdue) ?? inputs.bills.find((due) => due.dueToday);
  if (bill) return { id: "bill", text: bill.overdue ? `Pay ${bill.name} (${inrFull(bill.amount)}): it's overdue.` : `Pay ${bill.name} today (${inrFull(bill.amount)}).`, href: "/budget" };
  if (inputs.sipDebits.amount > 0) return { id: "sip-debit", text: `Keep ${inrFull(inputs.sipDebits.amount)} in the bank: ${inputs.sipDebits.names.join(", ")} ${inputs.sipDebits.names.length === 1 ? "debits" : "debit"} today.`, href: "/insights?tab=sips#sipcal-h" };
  return { id: "all-clear", text: "Nothing needs you today.", href: null };
}

// ---------------------------------------------------------------- weekly review

/** A Monday-to-Sunday week to review. */
export interface ReviewWeek {
  /** Monday, YYYY-MM-DD */
  start: string;
  /** Sunday, YYYY-MM-DD */
  end: string;
  /** the last day with data: Sunday, or today for the week in progress */
  through: string;
  label: string;
  current: boolean;
}

/** This week and the `count - 1` weeks before it, newest first. */
export function reviewWeeks(todayIso: string, count = 8): ReviewWeek[] {
  const monday = weekStartOf(todayIso);
  return Array.from({ length: count }, (_, weeksAgo) => {
    const start = addDays(monday, -7 * weeksAgo);
    const end = addDays(start, 6);
    const label = weeksAgo === 0 ? "This week so far" : weeksAgo === 1 ? "Last week" : `Week of ${new Date(`${start}T00:00:00`).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}`;
    return { start, end, through: weeksAgo === 0 ? todayIso : end, label, current: weeksAgo === 0 };
  });
}

/** Months (YYYY-MM) a week touches, so the budget for each can be loaded. */
export const monthsOfWeek = (week: Pick<ReviewWeek, "start" | "end">): string[] => [...new Set([week.start.slice(0, 7), week.end.slice(0, 7)])];

/** A money-in or money-out entry, as `/api/finance/history` returns it. */
export interface InvestmentMove {
  at: string;
  kind: string;
  instrument_id: string;
  name?: string | null;
  type: string;
  amount: number;
}

/** A SIP change, as `/api/finance/history` returns it. */
export interface SipEvent {
  at: string;
  fund_id: string;
  fund: string | null;
  event: string;
  old_amount: number | null;
  new_amount: number | null;
}

/** What the weekly review reads. A source that isn't loaded is null and its part is left out. */
export interface ReviewInputs {
  moves: InvestmentMove[] | null;
  sipEvents: SipEvent[] | null;
  /** statement lines and fixed bills of every month the week touches */
  budget: { transactions: BudgetTransaction[]; planned: Pick<PlannedRow, "isGroup" | "paidOn" | "actual">[] } | null;
}

/** The weekly review: money put in, SIP changes and budget for one week. */
export interface WeeklyReview {
  week: ReviewWeek;
  money: { putIn: number; takenOut: number; buys: number } | null;
  sipChanges: { fund: string; text: string; at: string }[] | null;
  budget: { spent: number; fixedPaid: number; saved: number; lines: number } | null;
}

const SIP_EVENT_TEXT: Record<string, (event: SipEvent) => string> = {
  started: (event) => `started at ${inrFull(event.new_amount ?? 0)}`,
  amount_changed: (event) => `${inrFull(event.old_amount ?? 0)} → ${inrFull(event.new_amount ?? 0)}`,
  paused: () => "paused",
  resumed: (event) => `resumed${event.new_amount ? ` at ${inrFull(event.new_amount)}` : ""}`,
  stopped: () => "stopped",
  step_up_on: () => "step-up turned on",
  step_up_off: () => "step-up turned off",
};

/** Everything that happened in one week, from the data Miradhana already keeps. */
export function weeklyReview(week: ReviewWeek, inputs: ReviewInputs): WeeklyReview {
  const inWeek = (day: string) => day >= week.start && day <= week.through;
  let money: WeeklyReview["money"] = null;
  if (inputs.moves) {
    const moves = inputs.moves.filter((move) => inWeek(indiaDay(move.at)));
    const buys = moves.filter((move) => move.type === "invest");
    money = {
      putIn: Math.round(buys.reduce((total, move) => total + Math.abs(move.amount), 0)),
      takenOut: Math.round(moves.filter((move) => move.type === "withdraw" || move.type === "exit").reduce((total, move) => total + Math.abs(move.amount), 0)),
      buys: buys.length,
    };
  }
  const sipChanges = inputs.sipEvents
    ? inputs.sipEvents
        .filter((event) => inWeek(indiaDay(event.at)))
        .sort((left, right) => left.at.localeCompare(right.at))
        .map((event) => ({ fund: splitName(event.fund ?? event.fund_id).short, text: (SIP_EVENT_TEXT[event.event] ?? (() => event.event))(event), at: indiaDay(event.at) }))
    : null;
  let budget: WeeklyReview["budget"] = null;
  if (inputs.budget) {
    const lines = inputs.budget.transactions.filter((transaction) => inWeek(transaction.date));
    // monthTotals keeps every line whose date starts with the month key, so "" keeps the week's lines as they are.
    const totals = monthTotals(lines, "");
    const fixedPaid = inputs.budget.planned.filter((row) => !row.isGroup && row.paidOn && inWeek(row.paidOn)).reduce((total, row) => total + row.actual, 0);
    budget = { spent: totals.spent, fixedPaid: Math.round(fixedPaid), saved: totals.saved, lines: lines.length };
  }
  return {
    week,
    money,
    sipChanges,
    budget,
  };
}
