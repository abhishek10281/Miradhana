"use client";

import { AppLink } from "@/components/AppLink";
import { useMemo, useState } from "react";
import { useOverviewData } from "@/lib/useOverviewData";
import { monthsOfWeek, reviewWeeks, weeklyReview } from "@/lib/overview";
import { fmtDate, inrFull, todayISO } from "@/lib/format";
import { Stat } from "@/components/ui";

/** How many weeks back the picker offers. */
const WEEKS_OFFERED = 8;

/**
 * Overview's weekly review, Monday to Sunday: money put in, SIP changes,
 * budget spent and fixed bills paid.
 * Folded until asked for. Opens on last week; this week so far and earlier weeks can be picked.
 */
export function WeeklyReview() {
  const weeks = useMemo(() => reviewWeeks(todayISO(), WEEKS_OFFERED), []);
  const [weekStart, setWeekStart] = useState(weeks[1].start);
  const week = weeks.find((option) => option.start === weekStart) ?? weeks[1];
  const months = monthsOfWeek(week);
  const { history, budgets } = useOverviewData(months);
  const monthBudgets = months.map((month) => budgets[month]);
  const budgetReady = monthBudgets.every((view) => view != null);
  const review = weeklyReview(week, {
    moves: history?.moves ?? null,
    sipEvents: history?.sipEvents ?? null,
    budget: budgetReady ? { transactions: monthBudgets.flatMap((view) => view!.transactions), planned: monthBudgets.flatMap((view) => view!.summary.planned) } : null,
  });
  const loading = history === undefined;

  return (
    <details className="section review">
      <summary>
        <h2 id="review-h">Weekly review</h2>
        <span className="small mute">money in, SIP changes and spending, week by week</span>
      </summary>
      <div className="section-head">
        <p className="small mute">
          {fmtDate(`${week.start}T00:00:00`, false)} – {fmtDate(`${week.end}T00:00:00`, false)}
          {week.current ? " · so far" : ""}
        </p>
        <label className="review-pick small">
          <span className="mute">Week</span>
          <select value={week.start} onChange={(event) => setWeekStart(event.target.value)}>
            {weeks.map((option) => (
              <option key={option.start} value={option.start}>
                {option.label}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="figs">
        <Stat
          label="Money put in"
          value={review.money ? inrFull(review.money.putIn) : loading ? "…" : "—"}
          sub={review.money ? `${review.money.buys ? `${review.money.buys} ${review.money.buys === 1 ? "purchase" : "purchases"}` : "nothing went in"}${review.money.takenOut ? ` · ${inrFull(review.money.takenOut)} taken out` : ""}` : "needs Finance history"}
        />
        <Stat
          label="SIP changes"
          value={review.sipChanges ? (review.sipChanges.length ? String(review.sipChanges.length) : "None") : loading ? "…" : "—"}
          sub={review.sipChanges?.length ? review.sipChanges.map((change) => `${change.fund}: ${change.text}`).join(" · ") : "no SIP started, changed or paused"}
        />
        <Stat
          label="Spent"
          value={review.budget ? inrFull(review.budget.spent) : budgetReady ? "—" : "…"}
          sub={review.budget ? (review.budget.lines ? `${inrFull(review.budget.fixedPaid)} of it fixed bills · ${inrFull(review.budget.saved)} to investments` : "no statement lines this week") : "from the budget"}
        />
      </div>
      <p className="small" style={{ marginTop: 10 }}>
        <AppLink href="/history">Money history</AppLink> · <AppLink href="/budget">Budget</AppLink>
      </p>
    </details>
  );
}
