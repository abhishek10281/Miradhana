"use client";

import { useState } from "react";
import { fmtDate, fmtMonth, inrFull } from "@/lib/format";
import type { BudgetView } from "@/lib/budget";
import { budgetRequest } from "@/lib/budgetClient";

/** 1 → "1st", 22 → "22nd", 13 → "13th". */
const ordinal = (day: number) => `${day}${day % 100 >= 11 && day % 100 <= 13 ? "th" : (["th", "st", "nd", "rd"][day % 10] ?? "th")}`;

/**
 * Your setup → Salary: one monthly amount that holds for every month from the
 * month shown until it's changed (a hike from a later month keeps earlier
 * months as they were), with the day it's usually credited. Below it, for
 * the month shown only: a different salary (a bonus month) and the balance
 * the month started with. Before migration 0008 the salary is entered month
 * by month.
 */
export function SalarySetup({ view, reload }: { view: BudgetView; reload: () => Promise<void> }) {
  const { month, setup, summary, setupReady } = view;
  const fixed = setup.salary;
  const [amount, setAmount] = useState(fixed ? String(fixed.amount) : "");
  const [creditDay, setCreditDay] = useState(fixed?.creditDay ? String(fixed.creditDay) : "");
  const [monthSalary, setMonthSalary] = useState("");
  const [opening, setOpening] = useState("");
  const [message, setMessage] = useState<{
    text: string;
    bad?: boolean;
  } | null>(null);
  const [busy, setBusy] = useState(false);
  // When the saved salary changes (after a save or another month), show it in the fields again; the message stays.
  const savedKey = `${fixed?.fromMonth}-${fixed?.amount}-${fixed?.creditDay}`;
  const [shownKey, setShownKey] = useState(savedKey);
  if (shownKey !== savedKey) {
    setShownKey(savedKey);
    setAmount(fixed ? String(fixed.amount) : "");
    setCreditDay(fixed?.creditDay ? String(fixed.creditDay) : "");
  }
  const overridden = summary.salary?.source === "manual";
  const openingByHand = summary.openingBalance?.source === "manual";
  const [monthOnlyOpen, setMonthOnlyOpen] = useState(overridden || openingByHand);

  const send = async (path: string, method: "PUT" | "DELETE", body: unknown, success: string) => {
    setBusy(true);
    const outcome = await budgetRequest(path, method, body);
    setBusy(false);
    setMessage(outcome.ok ? { text: success } : { text: outcome.error ?? "Couldn't save.", bad: true });
    if (outcome.ok) {
      setMonthSalary("");
      setOpening("");
      await reload();
    }
  };

  const saveFixed = () => {
    const value = Number(amount);
    if (!amount || !Number.isFinite(value) || value < 0)
      return setMessage({
        text: "Enter your monthly salary in rupees.",
        bad: true,
      });
    if (!setupReady) return void send("/api/budget/month", "PUT", { month, salary: value }, `Salary for ${fmtMonth(month)} saved.`);
    void send(
      "/api/budget/salary",
      "PUT",
      {
        amount: value,
        fromMonth: month,
        creditDay: creditDay ? Number(creditDay) : null,
      },
      `Salary ${inrFull(value)} from ${fmtMonth(month)} onward. Earlier months keep theirs.`,
    );
  };

  const credit = summary.salaryCredit;
  return (
    <div className="setup-block" id="budget-setup-salary">
      <h3>Salary</h3>
      <p className="small mute" style={{ margin: "0 0 12px" }}>
        {fixed
          ? `${inrFull(fixed.amount)} a month since ${fmtMonth(fixed.fromMonth)}${fixed.creditDay ? `, credited around the ${ordinal(fixed.creditDay)}` : ""}.`
          : setupReady
            ? "Set it once: it carries into every month until you change it."
            : "Saved for this month only until migration 0008_budget_setup.sql is applied."}
        {setup.nextSalary ? ` Changes to ${inrFull(setup.nextSalary.amount)} from ${fmtMonth(setup.nextSalary.fromMonth)}.` : ""}
        {credit ? ` This month's credit: ${inrFull(credit.amount)} on ${fmtDate(credit.on, false)}.` : ""}
      </p>
      <form
        className="setup-salary-form"
        onSubmit={(event) => {
          event.preventDefault();
          saveFixed();
        }}
      >
        <label className="field">
          <span>Monthly salary ₹ (in hand)</span>
          <input type="number" min={0} step="any" inputMode="decimal" value={amount} placeholder="e.g. 150000" onChange={(event) => setAmount(event.target.value)} />
        </label>
        {setupReady && (
          <label className="field">
            <span>Credited on day</span>
            <input type="number" min={1} max={31} inputMode="numeric" value={creditDay} placeholder="1–31" onChange={(event) => setCreditDay(event.target.value)} />
          </label>
        )}
        <button type="submit" className="btn primary sm" disabled={busy}>
          {fixed && fixed.fromMonth !== month ? `Change from ${fmtMonth(month)}` : "Save salary"}
        </button>
      </form>
      {fixed && fixed.fromMonth === month && view.salaries.length > 1 && (
        <button type="button" className="btn ghost sm" style={{ marginTop: 8 }} disabled={busy} onClick={() => void send(`/api/budget/salary?fromMonth=${month}`, "DELETE", undefined, `The change from ${fmtMonth(month)} is removed.`)}>
          Undo the change from {fmtMonth(month)}
        </button>
      )}
      <details className="setup-month-only" open={monthOnlyOpen} onToggle={(event) => setMonthOnlyOpen(event.currentTarget.open)}>
        <summary>Only for {fmtMonth(month)}: a different salary or the opening balance</summary>
        <form
          className="form"
          onSubmit={(event) => {
            event.preventDefault();
            const body: Record<string, unknown> = { month };
            if (monthSalary !== "") body.salary = Number(monthSalary);
            if (opening !== "") body.openingBalance = Number(opening);
            if (Object.keys(body).length > 1) void send("/api/budget/month", "PUT", body, `Saved for ${fmtMonth(month)}.`);
          }}
        >
          <label className="field">
            <span>Salary this month ₹</span>
            <input type="number" min={0} step="any" inputMode="decimal" value={monthSalary} placeholder={overridden ? String(summary.salary!.amount) : "e.g. with a bonus"} onChange={(event) => setMonthSalary(event.target.value)} />
          </label>
          <label className="field">
            <span>Started the month with ₹</span>
            <input type="number" step="any" inputMode="decimal" value={opening} placeholder={summary.openingBalance ? String(summary.openingBalance.amount) : "optional"} onChange={(event) => setOpening(event.target.value)} />
          </label>
          <button type="submit" className="btn sm" disabled={busy || (monthSalary === "" && opening === "")} style={{ alignSelf: "end" }}>
            Save for {fmtMonth(month)}
          </button>
        </form>
        {(overridden || openingByHand) && (
          <button
            type="button"
            className="btn ghost sm"
            style={{ marginTop: 8 }}
            disabled={busy}
            onClick={() => void send("/api/budget/month", "PUT", { month, salary: null, openingBalance: null }, `${fmtMonth(month)} uses the usual salary and the statement balance again.`)}
          >
            Clear {fmtMonth(month)}&apos;s own figures
          </button>
        )}
      </details>
      {message && (
        <p className={`notice ${message.bad ? "bad" : "ok"}`} role="status" style={{ marginTop: 12 }}>
          {message.text}
        </p>
      )}
    </div>
  );
}
