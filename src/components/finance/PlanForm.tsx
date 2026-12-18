"use client";

import { useState } from "react";
import { todayISO } from "@/lib/format";
import { splitName } from "@/lib/fundInsights";
import { sendJson } from "@/lib/useMfPlans";
import type { PlanKind } from "@/lib/mfWithdrawals";
import type { Fund } from "@/lib/types";

/**
 * The form that adds an SWP (₹ or units a month from one fund) or an STP (₹ a
 * month from one fund to another), with the day it runs, a start date and an
 * optional end. Saved through POST /api/finance/mf-plans.
 */
export function PlanForm({ funds, onSaved, onCancel }: { funds: Fund[]; onSaved: () => void; onCancel: () => void }) {
  const [kind, setKind] = useState<PlanKind>("swp");
  const [fromFund, setFromFund] = useState(funds[0]?.id ?? "");
  const [toFund, setToFund] = useState("");
  const [inUnits, setInUnits] = useState(false);
  const [amount, setAmount] = useState("");
  const [dayOfMonth, setDayOfMonth] = useState("10");
  const [startsOn, setStartsOn] = useState(todayISO());
  const [endsOn, setEndsOn] = useState("");
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const nameOf = (fundId: string) => funds.find((fund) => fund.id === fundId)?.name ?? null;

  const save = async () => {
    setSaving(true);
    setProblem(null);
    const figure = Number(amount);
    const result = await sendJson("/api/finance/mf-plans", "POST", {
      kind,
      from_fund_id: fromFund,
      from_fund: nameOf(fromFund),
      to_fund_id: kind === "stp" ? toFund : null,
      to_fund: kind === "stp" ? nameOf(toFund) : null,
      amount: kind === "stp" || !inUnits ? figure : null,
      units: kind === "swp" && inUnits ? figure : null,
      day_of_month: Number(dayOfMonth),
      starts_on: startsOn,
      ends_on: endsOn || null,
    });
    setSaving(false);
    if (result.error) setProblem(result.error);
    else onSaved();
  };

  return (
    <form
      className="panel"
      style={{ display: "grid", gap: 12, marginTop: 12 }}
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
      aria-label="New withdrawal or transfer plan"
    >
      <div className="seg" role="radiogroup" aria-label="Plan type">
        <button type="button" role="radio" aria-checked={kind === "swp"} onClick={() => setKind("swp")}>
          SWP: withdraw
        </button>
        <button type="button" role="radio" aria-checked={kind === "stp"} onClick={() => setKind("stp")}>
          STP: transfer
        </button>
      </div>
      <div className="row" style={{ gap: 12, alignItems: "end", flexWrap: "wrap" }}>
        <label className="field" style={{ minWidth: 220, flex: 1 }}>
          <span>{kind === "swp" ? "From fund" : "Transfer from"}</span>
          <select value={fromFund} onChange={(event) => setFromFund(event.target.value)} required>
            {funds.map((fund) => (
              <option key={fund.id} value={fund.id}>
                {splitName(fund.name).short}
              </option>
            ))}
          </select>
        </label>
        {kind === "stp" && (
          <label className="field" style={{ minWidth: 220, flex: 1 }}>
            <span>Transfer into</span>
            <select value={toFund} onChange={(event) => setToFund(event.target.value)} required>
              <option value="">Pick a fund</option>
              {funds
                .filter((fund) => fund.id !== fromFund)
                .map((fund) => (
                  <option key={fund.id} value={fund.id}>
                    {splitName(fund.name).short}
                  </option>
                ))}
            </select>
          </label>
        )}
      </div>
      <div className="row" style={{ gap: 12, alignItems: "end", flexWrap: "wrap" }}>
        <label className="field" style={{ width: 150 }}>
          <span>{kind === "swp" && inUnits ? "Units a month" : "₹ a month"}</span>
          <input type="number" min={0} step={kind === "swp" && inUnits ? 0.001 : 500} inputMode="decimal" value={amount} onChange={(event) => setAmount(event.target.value)} required placeholder={inUnits ? "e.g. 50" : "e.g. 10000"} />
        </label>
        {kind === "swp" && (
          <label className="row small" style={{ gap: 6 }}>
            <input type="checkbox" checked={inUnits} onChange={(event) => setInUnits(event.target.checked)} />
            in units
          </label>
        )}
        <label className="field" style={{ width: 110 }}>
          <span>Day of month</span>
          <input type="number" min={1} max={31} step={1} inputMode="numeric" value={dayOfMonth} onChange={(event) => setDayOfMonth(event.target.value)} required />
        </label>
        <label className="field" style={{ width: 160 }}>
          <span>Starts</span>
          <input type="date" value={startsOn} onChange={(event) => setStartsOn(event.target.value)} required />
        </label>
        <label className="field" style={{ width: 160 }}>
          <span>Ends (optional)</span>
          <input type="date" value={endsOn} onChange={(event) => setEndsOn(event.target.value)} />
        </label>
      </div>
      {problem && <p className="field-error">{problem}</p>}
      <div className="row" style={{ gap: 8 }}>
        <button type="submit" className="btn primary" disabled={saving || !fromFund || !(Number(amount) > 0)}>
          {saving ? "Saving…" : "Save plan"}
        </button>
        <button type="button" className="btn ghost" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </form>
  );
}
