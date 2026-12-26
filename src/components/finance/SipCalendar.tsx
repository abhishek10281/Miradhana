"use client";

import { useMemo } from "react";
import { useFunds, useSettings } from "@/lib/store";
import { fmtDate, inr, inrFull } from "@/lib/format";
import { splitName } from "@/lib/fundInsights";
import { sipCalendar } from "@/lib/planning";
import type { FundOrders } from "@/lib/useFundOrders";
import { Stat } from "@/components/ui";

const DAYS = Array.from({ length: 31 }, (_, index) => index + 1);
const ordinal = (day: number) => `${day}${day % 10 === 1 && day !== 11 ? "st" : day % 10 === 2 && day !== 12 ? "nd" : day % 10 === 3 && day !== 13 ? "rd" : "th"}`;
const monthName = (date: Date) => date.toLocaleDateString("en-IN", { month: "long" });

/**
 * Insights → SIP calendar: the day each running SIP debits, the
 * month's total, and how much still has to be in the bank this month. Days
 * come from the person's own setting, else the SIP's first saved order.
 */
export function SipCalendar({ orders }: { orders: FundOrders | null }) {
  const funds = useFunds();
  const setDays = useSettings((state) => state.sipDebitDays);
  const setDebitDay = useSettings((state) => state.setSipDebitDay);
  const guessed = useMemo(() => orders?.debitDays ?? {}, [orders]);
  const today = useMemo(() => new Date(), []);
  const calendar = useMemo(() => sipCalendar(funds.map((fund) => ({ id: fund.id, name: splitName(fund.name).short, sip: fund.sip })), setDays, guessed, today), [funds, setDays, guessed, today]);

  const next = calendar.nextDebit;
  const reminder = !next
    ? null
    : calendar.remainingThisMonth > 0
      ? `Keep ${inrFull(calendar.remainingThisMonth)} in the bank for the rest of ${monthName(today)}. Next: ${inrFull(next.amount)} on ${fmtDate(next.date, false)} (${next.names.join(", ")}).`
      : `${monthName(today)}'s SIPs have all gone out. Next: ${inrFull(next.amount)} on ${fmtDate(next.date, false)} (${next.names.join(", ")}).`;

  return (
    <section className="panel" aria-labelledby="sipcal-h">
      <div className="panel-head">
        <h2 id="sipcal-h">SIP calendar</h2>
        <span className="small mute">{calendar.entries.length ? `${calendar.entries.length} running SIPs` : ""}</span>
      </div>
      {calendar.entries.length === 0 ? (
        <div className="empty">
          <strong>No running SIPs</strong>SIPs from Kite (or amounts you set on the Funds tab) show up here with the day they debit.
        </div>
      ) : (
        <>
          <div className="figs tint tint-purple" style={{ marginBottom: 12 }}>
            <Stat label="Every month" value={inrFull(calendar.monthTotal)} sub="across running SIPs" />
            <Stat label={`Still to go, ${monthName(today)}`} value={inrFull(calendar.remainingThisMonth)} sub={calendar.unknownCount ? `plus ${inr(calendar.unknownTotal)} with no day set` : "from today to month end"} />
            <Stat label="Next debit" value={next ? fmtDate(next.date, false) : "—"} sub={next ? inrFull(next.amount) : "set the days below"} />
          </div>
          {reminder && (
            <p className="notice ok" role="status" style={{ margin: "0 0 12px" }}>
              {reminder}
            </p>
          )}
          <ul className="sipcal" aria-label="SIPs by debit day">
            {calendar.entries.map((entry) => (
              <li key={entry.id} className="sipcal-row">
                <span className={`sipcal-day${entry.day == null ? " unknown" : ""}`} aria-hidden>
                  {entry.day ?? "?"}
                </span>
                <div className="sipcal-what">
                  <span className="fund-name">{entry.name}</span>
                  <div className="small mute">
                    <span className="num">{inrFull(entry.amount)}</span>
                    {entry.next ? ` · next ${fmtDate(entry.next, false)}` : " · day not known"}
                    {entry.source === "orders" ? " · from your first SIP order" : entry.source === "set" ? " · set by you" : ""}
                  </div>
                </div>
                <label className="sipcal-pick small">
                  <span className="mute">Debits on</span>
                  <select value={setDays[entry.id] ?? ""} onChange={(event) => setDebitDay(entry.id, event.target.value === "" ? null : Number(event.target.value))} aria-label={`Debit day for ${entry.name}`}>
                    <option value="">{guessed[entry.id] ? `${ordinal(guessed[entry.id])} (from orders)` : "Not set"}</option>
                    {DAYS.map((day) => (
                      <option key={day} value={day}>
                        {ordinal(day)}
                      </option>
                    ))}
                  </select>
                </label>
              </li>
            ))}
          </ul>
          <p className="small mute" style={{ marginBottom: 0 }}>
            Kite&apos;s SIP list doesn&apos;t say which day a SIP debits, so Miradhana uses the day of its first saved order until you pick one. Days past a month&apos;s end debit on its last day.
          </p>
        </>
      )}
    </section>
  );
}
