/**
 * Mutual fund planning tools: SIP calendar, purchase lots with ELSS lock-in
 * and exit load. Pure; tested in scripts/test-planning.ts.
 */
import type { Fund } from "./types";
import { isElss, TAX } from "./insights";
import { parseISO, todayISO } from "./format";

const DAY = 864e5;
/** Floating-point slack when matching units between orders and holdings. */
const UNIT_EPSILON = 1e-6;

/** A mutual fund order row as `/api/finance/lots` returns it (a subset of `mf_orders`). */
export interface PlanningOrder {
  fund_id: string | null;
  fund: string | null;
  transaction_type: "BUY" | "SELL";
  is_sip: boolean | null;
  status: string | null;
  units: number | null;
  amount: number;
  /** YYYY-MM-DD */
  traded_on: string;
}

const isComplete = (order: PlanningOrder) => !order.status || /COMPLETE/i.test(order.status);

// ---------------------------------------------------------------- today's rupees


// ---------------------------------------------------------------- SIP calendar

/**
 * Debit day per fund guessed from saved orders: the most common day of the
 * month across the fund's SIP orders (or across its buys when no order is
 * marked as a SIP). Weekends and holidays move single instalments, so the
 * usual day beats the first one; a tie goes to the day seen first.
 */
export function inferredDebitDays(orders: PlanningOrder[]): Record<string, number> {
  const sipDays = new Map<string, number[]>();
  const buyDays = new Map<string, number[]>();
  const sorted = [...orders].sort((left, right) => left.traded_on.localeCompare(right.traded_on));
  for (const order of sorted) {
    if (!order.fund_id || order.transaction_type !== "BUY" || !isComplete(order) || !/^\d{4}-\d{2}-\d{2}/.test(order.traded_on)) continue;
    const target = order.is_sip ? sipDays : buyDays;
    const list = target.get(order.fund_id) ?? [];
    list.push(Number(order.traded_on.slice(8, 10)));
    target.set(order.fund_id, list);
  }
  const usual = (days: number[]) => {
    const counts = new Map<number, number>();
    for (const day of days) counts.set(day, (counts.get(day) ?? 0) + 1);
    // Map keeps insertion order, so on a tie the earliest-seen day stays.
    let best = days[0];
    for (const [day, count] of counts) if (count > (counts.get(best) ?? 0)) best = day;
    return best;
  };
  const days: Record<string, number> = {};
  for (const [fundId, list] of buyDays) days[fundId] = usual(list);
  for (const [fundId, list] of sipDays) days[fundId] = usual(list);
  return days;
}

/** The date a SIP set for `day` debits in a given month; days past the month's end fall on its last day. */
export function debitDate(day: number, year: number, monthIndex: number): Date {
  const lastDay = new Date(year, monthIndex + 1, 0).getDate();
  return new Date(year, monthIndex, Math.min(Math.max(1, Math.round(day)), lastDay));
}

/** One running SIP on the calendar. */
interface CalendarEntry {
  id: string;
  name: string;
  amount: number;
  /** day of the month it debits, or null when not known yet */
  day: number | null;
  /** where the day came from: set by the person, guessed from the first order, or not known */
  source: "set" | "orders" | "unknown";
  /** next debit on or after today, or null when the day isn't known */
  next: Date | null;
}

/** The SIP calendar: every running SIP's debit day, the month's total and what is still to go out. */
export interface SipCalendar {
  entries: CalendarEntry[];
  /** all running SIPs in a month */
  monthTotal: number;
  /** debits still to come this month (today included) */
  remainingThisMonth: number;
  /** SIPs with no known day, and their monthly total */
  unknownCount: number;
  unknownTotal: number;
  /** the next debit date and everything that goes out that day */
  nextDebit: { date: Date; amount: number; names: string[] } | null;
}

/**
 * The SIP calendar for running SIPs. A day the person set wins over one
 * guessed from orders. Sorted by the next debit date; unknown days last.
 */
export function sipCalendar(sips: { id: string; name: string; sip: number }[], setDays: Record<string, number>, guessedDays: Record<string, number>, today = new Date()): SipCalendar {
  const todayStart = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  const entries: CalendarEntry[] = sips
    .filter((sip) => sip.sip > 0)
    .map((sip) => {
      const ownDay = setDays[sip.id];
      const guessed = guessedDays[sip.id];
      const day = ownDay ?? guessed ?? null;
      let next: Date | null = null;
      if (day != null) {
        next = debitDate(day, today.getFullYear(), today.getMonth());
        if (next < todayStart) next = debitDate(day, today.getFullYear(), today.getMonth() + 1);
      }
      return { id: sip.id, name: sip.name, amount: sip.sip, day, source: ownDay != null ? "set" : guessed != null ? "orders" : "unknown", next };
    });
  entries.sort((left, right) => (left.next?.getTime() ?? Infinity) - (right.next?.getTime() ?? Infinity) || right.amount - left.amount);
  const known = entries.filter((entry) => entry.next);
  const remainingThisMonth = known.filter((entry) => entry.next!.getMonth() === today.getMonth() && entry.next!.getFullYear() === today.getFullYear()).reduce((total, entry) => total + entry.amount, 0);
  const first = known[0]?.next ?? null;
  const sameDay = first ? known.filter((entry) => entry.next!.getTime() === first.getTime()) : [];
  const unknown = entries.filter((entry) => entry.day == null);
  return {
    entries,
    monthTotal: entries.reduce((total, entry) => total + entry.amount, 0),
    remainingThisMonth,
    unknownCount: unknown.length,
    unknownTotal: unknown.reduce((total, entry) => total + entry.amount, 0),
    nextDebit: first ? { date: first, amount: sameDay.reduce((total, entry) => total + entry.amount, 0), names: sameDay.map((entry) => entry.name) } : null,
  };
}

// ---------------------------------------------------------------- purchase lots

/** Units bought on one day that are still held (after earlier sales, first in first out). */
interface Lot {
  /** stable id: purchase date and its order among that day's buys */
  id: string;
  /** YYYY-MM-DD */
  date: string;
  units: number;
  /** money put in for these units */
  cost: number;
}

/** A fund's lots still held, and units whose purchase date Miradhana doesn't know. */
export interface FundLots {
  lots: Lot[];
  unknownUnits: number;
  /** date of the fund's earliest saved buy (YYYY-MM-DD); units with unknown dates were bought before it */
  firstOrder: string | null;
}

/**
 * Purchase lots per fund from saved orders, matched to the units held today.
 * Sales take the oldest units first (as the tax rules do). When orders explain
 * fewer units than are held, the rest are "unknown" (bought before the saved
 * history); when they explain more (a sale Miradhana missed), the oldest lots
 * are trimmed.
 */
export function buildLots(orders: PlanningOrder[], unitsHeld: Record<string, number>): Record<string, FundLots> {
  const byFund = new Map<string, PlanningOrder[]>();
  for (const order of orders) {
    if (!order.fund_id || !isComplete(order) || !(order.units && order.units > 0)) continue;
    const list = byFund.get(order.fund_id) ?? [];
    list.push(order);
    byFund.set(order.fund_id, list);
  }
  const result: Record<string, FundLots> = {};
  for (const [fundId, held] of Object.entries(unitsHeld)) {
    const lots: Lot[] = [];
    // Same day: buys before sells, otherwise keep the saved order.
    const fundOrders = (byFund.get(fundId) ?? []).sort(
      (left, right) => left.traded_on.localeCompare(right.traded_on) || (left.transaction_type === right.transaction_type ? 0 : left.transaction_type === "BUY" ? -1 : 1),
    );
    const buysPerDay = new Map<string, number>();
    for (const order of fundOrders) {
      if (order.transaction_type === "BUY") {
        const date = order.traded_on.slice(0, 10);
        const sequence = (buysPerDay.get(date) ?? 0) + 1;
        buysPerDay.set(date, sequence);
        lots.push({ id: `${date}#${sequence}`, date, units: order.units!, cost: order.amount });
      } else takeOldest(lots, order.units!);
    }
    const firstBuy = fundOrders.find((order) => order.transaction_type === "BUY");
    const explained = lots.reduce((total, lot) => total + lot.units, 0);
    if (explained > held + UNIT_EPSILON) takeOldest(lots, explained - held);
    const remaining = lots.reduce((total, lot) => total + lot.units, 0);
    result[fundId] = { lots, unknownUnits: Math.max(0, held - remaining) < UNIT_EPSILON ? 0 : Math.max(0, held - remaining), firstOrder: firstBuy ? firstBuy.traded_on.slice(0, 10) : null };
  }
  return result;
}

/** Remove `units` from the oldest lots, reducing their cost in proportion. */
function takeOldest(lots: Lot[], units: number) {
  let left = units;
  while (left > UNIT_EPSILON && lots.length) {
    const oldest = lots[0];
    if (oldest.units <= left + UNIT_EPSILON) {
      left -= oldest.units;
      lots.shift();
    } else {
      oldest.cost *= (oldest.units - left) / oldest.units;
      oldest.units -= left;
      left = 0;
    }
  }
}

// ---------------------------------------------------------------- exit load and lock-in

/** A fund's exit load as the person sets it, e.g. 1% if sold within 365 days. */
export interface ExitLoadRule {
  percent: number;
  days: number;
}

/** One lot in the sell check. */
interface LotCheck extends Lot {
  value: number;
  /** ELSS unlock date (YYYY-MM-DD) when still locked */
  lockedUntil: string | null;
  /** last day the exit load applies (YYYY-MM-DD) when it still does */
  exitLoadUntil: string | null;
  /** held longer than the long-term period for tax */
  longTerm: boolean;
}

/** What selling a fund today would run into: locked units, exit load and short-term gains. */
export interface SellCheck {
  id: string;
  name: string;
  elss: boolean;
  nav: number;
  rule: ExitLoadRule | null;
  lots: LotCheck[];
  unknownUnits: number;
  unknownValue: number;
  lockedUnits: number;
  lockedValue: number;
  /** the next ELSS lot to unlock */
  nextUnlock: { date: string; units: number; value: number } | null;
  /**
   * ELSS units with no known purchase date that may still be locked: they were
   * bought before the earliest saved order, so they are free by `maybeLockedUntil`
   * at the latest (null when no order is saved at all and no bound is known).
   */
  maybeLockedUnits: number;
  maybeLockedValue: number;
  maybeLockedUntil: string | null;
  /** units (and value) that can be sold today, unknown-date units included unless they may be ELSS-locked */
  sellableUnits: number;
  sellableValue: number;
  /** sellable units still under the exit load, and what the load would cost today */
  exitLoadUnits: number;
  exitLoadCost: number;
  /** the day after which no known lot pays the exit load */
  exitLoadFreeFrom: string | null;
  /** gains on known sellable lots held for the short-term period or less (equity only) */
  shortTermGain: number;
}

/** Same calendar date `years` later, as YYYY-MM-DD. */
const addYears = (iso: string, years: number) => {
  const date = parseISO(iso);
  return todayISO(new Date(date.getFullYear() + years, date.getMonth(), date.getDate()));
};
const addDays = (iso: string, days: number) => todayISO(new Date(parseISO(iso).getTime() + days * DAY));
const addMonths = (iso: string, months: number) => {
  const date = parseISO(iso);
  return todayISO(new Date(date.getFullYear(), date.getMonth() + months, date.getDate()));
};

/**
 * Sell check for one fund. ELSS lots are locked for 3 years from their
 * purchase date; lots held for fewer days than the exit-load rule pay its
 * percentage on today's value. Units with unknown purchase dates count as
 * sellable with no exit load, and are reported separately; for ELSS they are
 * held back as "may be locked" unless the earliest saved order is over 3
 * years old (they were bought before it, so their lock-in has ended). Kite
 * keeps only 7 days of orders, so without a tradebook import this matters.
 */
export function sellCheck(fund: Pick<Fund, "id" | "name" | "category" | "units" | "current">, fundLots: FundLots | undefined, rule: ExitLoadRule | null | undefined, today = new Date()): SellCheck {
  const nav = fund.units > 0 ? fund.current / fund.units : 0;
  const elss = isElss(fund.name);
  const todayKey = todayISO(today);
  const activeRule = rule && rule.percent > 0 && rule.days > 0 ? rule : null;
  const lots: LotCheck[] = (fundLots?.lots ?? []).map((lot) => {
    const unlock = addYears(lot.date, TAX.elssLockYears);
    const loadEnds = activeRule ? addDays(lot.date, activeRule.days - 1) : null;
    return {
      ...lot,
      value: lot.units * nav,
      lockedUntil: elss && unlock > todayKey ? unlock : null,
      exitLoadUntil: loadEnds && loadEnds >= todayKey ? loadEnds : null,
      longTerm: addMonths(lot.date, TAX.longTermMonths) < todayKey,
    };
  });
  const unknownUnits = fundLots ? fundLots.unknownUnits : fund.units;
  const firstOrder = fundLots?.firstOrder ?? null;
  const unknownBound = firstOrder ? addYears(firstOrder, TAX.elssLockYears) : null;
  const maybeLocked = elss && unknownUnits > 0 && (unknownBound == null || unknownBound > todayKey);
  const maybeLockedUnits = maybeLocked ? unknownUnits : 0;
  const freeUnknownUnits = unknownUnits - maybeLockedUnits;
  const locked = lots.filter((lot) => lot.lockedUntil);
  const sellable = lots.filter((lot) => !lot.lockedUntil);
  const underLoad = sellable.filter((lot) => lot.exitLoadUntil);
  const nextLocked = [...locked].sort((left, right) => left.lockedUntil!.localeCompare(right.lockedUntil!))[0];
  const nextUnlockLots = nextLocked ? locked.filter((lot) => lot.lockedUntil === nextLocked.lockedUntil) : [];
  const lastLoadDay = underLoad.map((lot) => lot.exitLoadUntil!).sort().at(-1) ?? null;
  return {
    id: fund.id,
    name: fund.name,
    elss,
    nav,
    rule: activeRule,
    lots,
    unknownUnits,
    unknownValue: unknownUnits * nav,
    lockedUnits: locked.reduce((total, lot) => total + lot.units, 0),
    lockedValue: locked.reduce((total, lot) => total + lot.value, 0),
    nextUnlock: nextLocked ? { date: nextLocked.lockedUntil!, units: nextUnlockLots.reduce((total, lot) => total + lot.units, 0), value: nextUnlockLots.reduce((total, lot) => total + lot.value, 0) } : null,
    maybeLockedUnits,
    maybeLockedValue: maybeLockedUnits * nav,
    maybeLockedUntil: maybeLocked ? unknownBound : null,
    sellableUnits: sellable.reduce((total, lot) => total + lot.units, 0) + freeUnknownUnits,
    sellableValue: sellable.reduce((total, lot) => total + lot.value, 0) + freeUnknownUnits * nav,
    exitLoadUnits: underLoad.reduce((total, lot) => total + lot.units, 0),
    exitLoadCost: activeRule ? underLoad.reduce((total, lot) => total + lot.value, 0) * (activeRule.percent / 100) : 0,
    exitLoadFreeFrom: lastLoadDay ? addDays(lastLoadDay, 1) : null,
    shortTermGain: fund.category === "Equity" ? sellable.filter((lot) => !lot.longTerm).reduce((total, lot) => total + (lot.value - lot.cost), 0) : 0,
  };
}
