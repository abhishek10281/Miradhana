/**
 * Alerts: rule checks over data Miradhana already has (funds, the target split,
 * SIP checks and this month's budget), and what the person dismissed or
 * snoozed. Pure; tested in scripts/test-alerts.ts. The same checks can run on
 * the server later for phone notifications (see docs/planning/features.md, Alerts).
 */
import { drift, type SipRow, type MoveRow, type Split, sipChecks } from "./insights";
import type { PlannedRow } from "./budget";
import type { Fund } from "./types";
import { inr, inrFull } from "./format";
import { splitName } from "./fundInsights";

const DAY = 864e5;

// The kinds of alert Miradhana raises.
type AlertKind = "fund-down" | "drift" | "missed-sip" | "bill-overdue";

/** Per-rule on/off and thresholds, saved in the store and synced across devices. */
export interface AlertRules {
  /** a fund worth this many % less than the money put in it */
  fundDown: { on: boolean; percent: number };
  /** the split between fund types this many points off the target */
  drift: { on: boolean; band: number };
  /** a running SIP with no instalment for over 35 days */
  missedSip: { on: boolean };
  /** a fixed budget bill past its due day (plus the budget's grace days) and not paid */
  billOverdue: { on: boolean };
}

/** Limits for the thresholds a person can set. */
export const ALERT_LIMITS = { fundDownPercent: { min: 1, max: 90 }, driftBand: { min: 1, max: 50 } } as const;

/** Every rule on: a fund 10% below what went in, drift of 5 points (the rebalancing band Insights uses). */
export const DEFAULT_ALERT_RULES: AlertRules = {
  fundDown: { on: true, percent: 10 },
  drift: { on: true, band: 5 },
  missedSip: { on: true },
  billOverdue: { on: true },
};

const isRecord = (value: unknown): value is Record<string, unknown> => !!value && typeof value === "object" && !Array.isArray(value);
const clamp = (value: unknown, limits: { min: number; max: number }, fallback: number) =>
  typeof value === "number" && Number.isFinite(value) ? Math.min(limits.max, Math.max(limits.min, value)) : fallback;
const switchOf = (value: unknown, fallback: boolean) => (isRecord(value) && typeof value.on === "boolean" ? value.on : fallback);

/** Saved alert rules in today's shape: anything missing or out of range falls back to the defaults or the limits. */
export function normalizeAlertRules(saved: unknown): AlertRules {
  if (!isRecord(saved)) return DEFAULT_ALERT_RULES;
  const fundDown = isRecord(saved.fundDown) ? saved.fundDown : {};
  const driftRule = isRecord(saved.drift) ? saved.drift : {};
  return {
    fundDown: { on: switchOf(saved.fundDown, DEFAULT_ALERT_RULES.fundDown.on), percent: clamp(fundDown.percent, ALERT_LIMITS.fundDownPercent, DEFAULT_ALERT_RULES.fundDown.percent) },
    drift: { on: switchOf(saved.drift, DEFAULT_ALERT_RULES.drift.on), band: clamp(driftRule.band, ALERT_LIMITS.driftBand, DEFAULT_ALERT_RULES.drift.band) },
    missedSip: { on: switchOf(saved.missedSip, DEFAULT_ALERT_RULES.missedSip.on) },
    billOverdue: { on: switchOf(saved.billOverdue, DEFAULT_ALERT_RULES.billOverdue.on) },
  };
}

/** One alert to show. `id` names the situation, so a dismissal lasts until the situation is a new one. */
export interface Alert {
  id: string;
  kind: AlertKind;
  title: string;
  detail: string;
  /** where to go to act on it */
  href: string;
}

/** "2026-12" for a date, in local time. */
const monthOf = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
const ordinal = (day: number) => `${day}${day % 10 === 1 && day !== 11 ? "st" : day % 10 === 2 && day !== 12 ? "nd" : day % 10 === 3 && day !== 13 ? "rd" : "th"}`;

/**
 * Funds worth more than `percent` % less than the money put in them (Kite's
 * invested amount, not a past peak or yesterday's value). One alert per fund
 * per month: dismissing it hides it until next month, when it comes back if
 * the fund is still down.
 */
export function fundDownAlerts(funds: Pick<Fund, "id" | "name" | "invested" | "current">[], percent: number, today: Date): Alert[] {
  return funds
    .filter((fund) => fund.invested > 0 && fund.current < fund.invested * (1 - percent / 100))
    .map((fund) => ({ fund, loss: ((fund.invested - fund.current) / fund.invested) * 100 }))
    .sort((left, right) => right.loss - left.loss)
    .map(({ fund, loss }) => ({
      id: `fund-down:${fund.id}:${monthOf(today)}`,
      kind: "fund-down" as const,
      title: `${splitName(fund.name).short} is ${loss.toFixed(1)}% below what you put in`,
      detail: `Worth ${inrFull(fund.current)} against ${inrFull(fund.invested)} put in (alert at ${percent}% down).`,
      href: "/overview?tab=holdings#funds-h",
    }));
}

/**
 * The split between fund types (by value today) more than `band` points off
 * the target, with where to send this month's SIPs, from `drift` in insights.ts.
 * One alert per month.
 */
export function driftAlert(funds: Fund[], target: Split | null, band: number, today: Date): Alert | null {
  if (!target || !funds.some((fund) => fund.current > 0)) return null;
  const monthly = funds.reduce((total, fund) => total + fund.sip, 0);
  const result = drift(funds, target, monthly, band);
  if (!result.needsAttention) return null;
  const worst = result.rows.reduce((largest, row) => (Math.abs(row.drift) > Math.abs(largest.drift) ? row : largest));
  const direction = worst.drift > 0 ? "above" : "below";
  const sendTo = result.direct.filter((part) => part.amount > 0).map((part) => `${part.cat} ${inr(part.amount)}`);
  return {
    id: `drift:${monthOf(today)}`,
    kind: "drift",
    title: `${worst.cat} is ${Math.round(Math.abs(worst.drift))} points ${direction} your target`,
    detail: `${worst.cat} is ${Math.round(worst.share)}% of your funds against ${Math.round(worst.target)}%.${sendTo.length && monthly > 0 ? ` Send this month's SIPs: ${sendTo.join(" · ")}.` : ""}`,
    href: "/insights",
  };
}

/**
 * Running SIPs with no instalment for over 35 days, from `sipChecks` in
 * insights.ts. The id carries the last instalment seen, so once a new one
 * arrives a later miss is a new alert.
 */
export function missedSipAlerts(sips: SipRow[], moves: MoveRow[], trackingSince: string | null, today: Date): Alert[] {
  return sipChecks(sips, moves, trackingSince, today).missing.map((missing) => ({
    id: `missed-sip:${missing.fund_id}:${missing.last?.slice(0, 10) ?? "none"}`,
    kind: "missed-sip" as const,
    title: `No SIP instalment for ${splitName(missing.fund).short} in ${missing.gap} days`,
    detail: `${inrFull(missing.amount)} a month${missing.last ? `, last seen ${new Date(missing.last).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}` : ""}. A failed mandate or a bank issue is the usual cause.`,
    href: "/insights?tab=sips#sipc-h",
  }));
}

/** This month's fixed bills that are overdue (past the due day plus the budget's grace days, not paid). */
export function billOverdueAlerts(planned: Pick<PlannedRow, "id" | "name" | "isGroup" | "status" | "planned" | "dueDay">[], month: string): Alert[] {
  return planned
    .filter((row) => !row.isGroup && row.status === "overdue")
    .map((row) => ({
      id: `bill-overdue:${row.id}:${month}`,
      kind: "bill-overdue" as const,
      title: `${row.name} is overdue`,
      detail: `${inrFull(row.planned)}${row.dueDay ? `, due on the ${ordinal(row.dueDay)}` : ""}. Paid already? Tick it off in the budget.`,
      href: "/budget",
    }));
}

/** What the checks read. A source that hasn't loaded (or isn't available) is null and its rule is skipped. */
export interface AlertInputs {
  funds: Fund[];
  targetSplit: Split | null;
  /** from /api/finance/history */
  history: { sips: SipRow[]; moves: MoveRow[]; trackingSince: string | null } | null;
  /** this month's planned rows from /api/budget */
  budget: { month: string; planned: Pick<PlannedRow, "id" | "name" | "isGroup" | "status" | "planned" | "dueDay">[] } | null;
}

/** Every alert the switched-on rules raise today, most pressing kinds first. */
export function activeAlerts(inputs: AlertInputs, rules: AlertRules, today = new Date()): Alert[] {
  const alerts: Alert[] = [];
  if (rules.missedSip.on && inputs.history) alerts.push(...missedSipAlerts(inputs.history.sips, inputs.history.moves, inputs.history.trackingSince, today));
  if (rules.billOverdue.on && inputs.budget) alerts.push(...billOverdueAlerts(inputs.budget.planned, inputs.budget.month));
  if (rules.fundDown.on) alerts.push(...fundDownAlerts(inputs.funds, rules.fundDown.percent, today));
  if (rules.drift.on) {
    const driftResult = driftAlert(inputs.funds, inputs.targetSplit, rules.drift.band, today);
    if (driftResult) alerts.push(driftResult);
  }
  return alerts;
}

/** Dismissed and snoozed alerts by id: `until` null means dismissed, otherwise hidden until that time. */
export type AlertDismissals = Record<string, { at: string; until: string | null }>;

/** Dismissals older than this are dropped, so the saved list stays small (alert ids change at least monthly). */
const KEEP_DAYS = 120;

/** The alerts not dismissed and not snoozed at `now`. */
export function visibleAlerts(alerts: Alert[], dismissals: AlertDismissals, now = new Date()): Alert[] {
  return alerts.filter((alert) => {
    const dismissal = dismissals[alert.id];
    if (!dismissal) return true;
    return dismissal.until != null && new Date(dismissal.until).getTime() <= now.getTime();
  });
}

/** Dismiss an alert (`snoozeDays` null) or snooze it for some days; also drops dismissals older than 120 days. */
export function withDismissal(dismissals: AlertDismissals, id: string, snoozeDays: number | null, now = new Date()): AlertDismissals {
  const kept = Object.fromEntries(Object.entries(dismissals).filter(([, dismissal]) => now.getTime() - new Date(dismissal.at).getTime() < KEEP_DAYS * DAY));
  return { ...kept, [id]: { at: now.toISOString(), until: snoozeDays == null ? null : new Date(now.getTime() + snoozeDays * DAY).toISOString() } };
}

/** Saved dismissals in today's shape: entries that aren't `{at, until}` are dropped. */
export function normalizeDismissals(saved: unknown): AlertDismissals {
  if (!isRecord(saved)) return {};
  return Object.fromEntries(
    Object.entries(saved).filter(([, dismissal]) => isRecord(dismissal) && typeof dismissal.at === "string" && (dismissal.until === null || typeof dismissal.until === "string")),
  ) as AlertDismissals;
}
