"use client";

import { useState } from "react";
import { inr, inrFull } from "@/lib/format";
import { EMPTY_SLIP_FIGURES, financialYearMonths, monthLabel, slipMonths, type SalarySlip, type SalaryYear } from "@/lib/salarySlips";
import { SalarySlipForm } from "./SalarySlipForm";

/** Gross pay in the months whose slip has no net pay, so the take-home share compares like with like. */
function grossWithoutNetPay(slips: SalarySlip[], financialYear: string): number {
  return slips.filter((slip) => slip.netPay <= 0).reduce((total, slip) => total + slip.gross * slipMonths(slip, financialYear).length, 0);
}

/** A new slip's suggested months: from the month after the latest slip (or April) to March, or to this month if sooner. */
function suggestedSlip(financialYear: string, slips: SalarySlip[], thisMonth: string): SalarySlip {
  const months = financialYearMonths(financialYear);
  const latestEnd = slips.map((slip) => slip.toMonth).sort().at(-1);
  const fromMonth = months.find((month) => !latestEnd || month > latestEnd) ?? months[0];
  const toMonth = thisMonth >= fromMonth && thisMonth <= months[11] ? thisMonth : months[11];
  return { id: crypto.randomUUID(), employer: "", fromMonth, toMonth, ...EMPTY_SLIP_FIGURES };
}

/**
 * Tax → Salary slips: one row per slip with its employer and months,
 * the year's salary, TDS and take-home pay added up across employers, and notes on months
 * with no slip and on TDS when there's more than one employer. "Add salary
 * slip" asks for the employer and the months, then the figures.
 */
export function SalarySlipsCard({
  financialYear,
  slips,
  year,
  thisMonth,
  balance,
  onChange,
}: {
  financialYear: string;
  slips: SalarySlip[];
  year: SalaryYear;
  thisMonth: string;
  /** the year's tax still to pay after TDS and advance tax (negative: a refund), from the estimate above */
  balance: number;
  onChange: (slips: SalarySlip[]) => void;
}) {
  const [editing, setEditing] = useState<SalarySlip | null>(null);
  const isNew = editing !== null && !slips.some((slip) => slip.id === editing.id);
  const sorted = [...slips].sort((first, second) => first.fromMonth.localeCompare(second.fromMonth) || first.employer.localeCompare(second.employer));

  /** Saves the slip being edited (new or changed) and closes the form. */
  const save = (saved: SalarySlip) => {
    onChange(isNew ? [...slips, saved] : slips.map((slip) => (slip.id === saved.id ? saved : slip)));
    setEditing(null);
  };

  return (
    <section className="panel section" aria-labelledby="slips-h">
      <div className="panel-head">
        <h2 id="slips-h">Salary slips</h2>
        <span className="small mute">{slips.length ? `${year.monthsCovered} of 12 months · FY ${financialYear}` : `FY ${financialYear}`}</span>
      </div>
      {!slips.length && !editing && (
        <p className="small mute" style={{ marginTop: 0 }}>
          Add a slip for each employer and the months it covers: the year&apos;s salary, TDS, PF and professional tax are worked out from them. Changed jobs? Add one slip per employer.
        </p>
      )}

      {sorted.length > 0 && (
        <>
          <ul className="slip-list">
            {sorted.map((slip) => {
              const count = slipMonths(slip, financialYear).length;
              return (
                <li key={slip.id} className="slip-row">
                  <div>
                    <strong>{slip.employer}</strong>
                    <div className="small mute">
                      {monthLabel(slip.fromMonth)}
                      {slip.toMonth !== slip.fromMonth ? ` – ${monthLabel(slip.toMonth)}` : ""} · {count} {count === 1 ? "month" : "months"}
                    </div>
                  </div>
                  <dl className="slip-figures">
                    <div>
                      <dt>Gross a month</dt>
                      <dd>{inrFull(slip.gross)}</dd>
                    </div>
                    <div>
                      <dt>TDS a month</dt>
                      <dd>{inrFull(slip.tds)}</dd>
                    </div>
                    <div>
                      <dt>In hand a month</dt>
                      <dd>{slip.netPay > 0 ? inrFull(slip.netPay) : <span className="mute">not added</span>}</dd>
                    </div>
                    <div>
                      <dt>For these months</dt>
                      <dd>{inrFull(slip.gross * count)}</dd>
                    </div>
                  </dl>
                  <div className="slip-actions">
                    <button type="button" className="btn ghost sm" onClick={() => setEditing(slip)} aria-label={`Edit ${slip.employer} slip`}>
                      Edit
                    </button>
                    <button type="button" className="btn ghost sm" onClick={() => onChange(slips.filter((other) => other.id !== slip.id))} aria-label={`Remove ${slip.employer} slip`}>
                      Remove
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
          <p className="small slip-total">
            <strong>From your slips: {inrFull(year.gross)} gross</strong> · TDS {inrFull(year.tds)} · PF {inr(year.employeePf)} · professional tax {inr(year.professionalTax)}
            {year.employerNps ? ` · employer NPS ${inr(year.employerNps)}` : ""}
          </p>
          {year.netPay > 0 && (
            <p className="small slip-total">
              <strong>In hand: {inrFull(year.netPay)}</strong> over {year.monthsCovered - year.monthsWithoutNetPay} {year.monthsCovered - year.monthsWithoutNetPay === 1 ? "month" : "months"}
              {year.monthsWithoutNetPay > 0 ? ` (${year.monthsWithoutNetPay} more ${year.monthsWithoutNetPay === 1 ? "month has" : "months have"} no net pay on the slip)` : ""} · {Math.round((year.netPay / Math.max(1, year.gross - grossWithoutNetPay(slips, financialYear))) * 100)}% of gross for those months
            </p>
          )}
        </>
      )}

      {year.employers.length > 1 && (
        <p className="small" style={{ marginBottom: 0 }}>
          {year.employers.length} employers this year ({year.employers.map((employer) => `${employer.employer}: ${inr(employer.gross)} over ${employer.months} ${employer.months === 1 ? "month" : "months"}`).join(" · ")}). Each one works out TDS as if its salary were your only income, so together they can take too little.{" "}
          {balance > 0 ? `Here they're ${inrFull(balance)} short of the year's tax: pay it as advance tax, or tell your current employer about the earlier salary (Form 12B).` : "Here the TDS covers the year's tax."}
        </p>
      )}
      {year.gaps.length > 0 && (
        <p className="small warn" style={{ marginBottom: 0 }}>
          No slip for {year.gaps.map(monthLabel).join(", ")}. Between jobs, or a slip still to add?
        </p>
      )}

      {editing ? (
        <SalarySlipForm key={editing.id} financialYear={financialYear} initial={editing} otherSlips={slips.filter((slip) => slip.id !== editing.id)} onSave={save} onCancel={() => setEditing(null)} />
      ) : (
        <button type="button" className="btn sm" style={{ marginTop: 12 }} onClick={() => setEditing(suggestedSlip(financialYear, slips, thisMonth))}>
          {slips.length ? "Add another slip" : "Add salary slip"}
        </button>
      )}
    </section>
  );
}
