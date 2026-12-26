"use client";

import { useEffect, useMemo, useState } from "react";
import { splitName } from "@/lib/fundInsights";
import { PageTabs } from "@/components/PageTabs";
import { SipHistory } from "@/components/finance/SipHistory";
import { WithdrawalHistory } from "@/components/finance/WithdrawalHistory";
import { Area, AreaChart, Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { fmtDate, fmtMonth, inr, inrFull } from "@/lib/format";
import { useSyncStatus } from "@/components/StateSync";
import { Stat } from "@/components/ui";
import { BrokerPills } from "@/components/brokers/BrokerPills";
import { isBrokerId } from "@/lib/brokers";

type Snap = { id: string; taken_at: string; mf_invested: number; mf_current: number; stocks_invested: number; stocks_current: number };
type Inv = { at: string; kind: "mf" | "stock"; instrument_id: string; name: string; type: "opening" | "invest" | "withdraw" | "exit"; amount: number; broker: string | null };
type SipEv = { at: string; fund_id: string; fund: string | null; event: string; old_amount: number | null; new_amount: number | null };
type Data = { configured: boolean; error?: string; snapshots?: Snap[]; investments?: Inv[]; sipEvents?: SipEv[] };

const monthKey = (iso: string) => iso.slice(0, 7);
const monthLabel = (yearMonth: string) => fmtMonth(yearMonth, true);

const EVENT: Record<string, (sipEv: SipEv) => string> = {
  started: (sipEv) => `Started at ${inrFull(sipEv.new_amount ?? 0)}/mo`,
  amount_changed: (sipEv) => `${inrFull(sipEv.old_amount ?? 0)} → ${inrFull(sipEv.new_amount ?? 0)}/mo`,
  paused: () => "Paused",
  resumed: (sipEv) => `Resumed at ${inrFull(sipEv.new_amount ?? 0)}/mo`,
  stopped: () => "Stopped",
  step_up_on: () => "Step-up turned on",
  step_up_off: () => "Step-up turned off",
};

/** History: SIPs by financial year, invested vs value over time, money put in per month, SIP changes and recorded SWP/STP redemptions and switches. */
export function FinanceHistory() {
  const [history, setHistory] = useState<Data | null>(null);
  const sync = useSyncStatus();

  useEffect(() => {
    let off = false;
    fetch("/api/finance/history", { cache: "no-store" })
      .then(async (response) => {
        const loaded = (await response.json().catch(() => ({}))) as Data;
        if (!response.ok) return { configured: true, error: loaded.error === "unauthorized" ? "your session has expired, sign in again" : loaded.error ?? `server error ${response.status}` } as Data;
        return loaded;
      })
      .then((response: Data) => !off && setHistory(response))
      .catch(() => !off && setHistory({ configured: true, error: "Couldn't reach the server." }));
    return () => {
      off = true;
    };
  }, []);

  const series = useMemo(
    () =>
      (history?.snapshots ?? []).map((snapshot) => ({
        time: snapshot.taken_at,
        invested: Number(snapshot.mf_invested) + Number(snapshot.stocks_invested),
        current: Number(snapshot.mf_current) + Number(snapshot.stocks_current),
      })),
    [history],
  );

  const monthly = useMemo(() => {
    const byMonth = new Map<string, number>();
    for (const investment of history?.investments ?? []) if (investment.type !== "opening") byMonth.set(monthKey(investment.at), (byMonth.get(monthKey(investment.at)) ?? 0) + Number(investment.amount));
    return [...byMonth.entries()].sort(([leftKey], [rightKey]) => leftKey.localeCompare(rightKey)).slice(-12).map(([key, value]) => ({ key, label: monthLabel(key), amount: value }));
  }, [history]);

  if (!history) return <div className="panel"><p className="mute">Loading history…</p></div>;

  if (history.configured === false)
    return (
      <div className="panel" style={{ display: "grid", gap: 8 }}>
        <h2>History isn&apos;t switched on yet</h2>
        <p className="mute" style={{ margin: 0, maxWidth: "60ch" }}>
          The database isn&apos;t reachable, so snapshots, money put in each month and SIP changes can&apos;t be read. Open Setup check from the account menu to see why.
        </p>
      </div>
    );

  if (history.error) return <div className="panel"><p style={{ color: "var(--bad)", margin: 0 }}>History couldn&apos;t load: {history.error}</p></div>;

  const snaps = history.snapshots ?? [];
  const first = series[0];
  const latest = series[series.length - 1];
  const thisMonth = monthly.find((month) => month.key === monthKey(new Date().toISOString()))?.amount ?? 0;
  const changes = (history.investments ?? []).filter((investment) => investment.type !== "opening").slice(0, 25);

  const sipsTab = (
    <div className="grid">
      <SipHistory />
      <div className="panel">
        <h2>SIP changes</h2>
        {(history.sipEvents ?? []).length === 0 ? (
          <p className="mute">No changes yet. Starts, pauses and amount changes will be listed here.</p>
        ) : (
          <ul className="timeline-list">
            {(history.sipEvents ?? []).slice(0, 20).map((sipEv) => (
              <li key={`${sipEv.at}-${sipEv.fund_id}-${sipEv.event}`}>
                <span className="small mute nowrap">{fmtDate(sipEv.at)}</span>
                <span>
                  <b>{sipEv.fund ?? sipEv.fund_id}</b>
                  <span className="small mute"> · {(EVENT[sipEv.event] ?? (() => sipEv.event))(sipEv)}</span>
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );

  const moneyTab = (
    <div className="grid">
      <div className="figs tint tint-purple">
        <Stat label="Snapshots" value={snaps.length} sub={first ? `since ${fmtDate(first.time)}` : "none yet"} />
        <Stat label="Put in since first snapshot" value={latest && first ? inr(latest.invested - first.invested) : "—"} sub={latest ? `${inr(latest.invested)} in total` : undefined} />
        <Stat label="Put in this month" value={inr(thisMonth)} sub="funds and stocks" />
        <Stat
          label="Settings"
          value={sync === "synced" ? "Synced" : sync === "saving" ? "Saving…" : sync === "error" ? "Not saved" : "—"}
          sub="every edit is kept in history"
        />
      </div>

      <div className="panel">
        <h2>Invested and value over time</h2>
        {series.length < 2 ? (
          <p className="mute">The trend appears after the second sync. Latest: {latest ? `${inr(latest.invested)} put in, worth ${inr(latest.current)}` : "no snapshots yet"}.</p>
        ) : (
          <div style={{ width: "100%", height: 280 }}>
            <ResponsiveContainer>
              <AreaChart data={series} margin={{ top: 8, right: 12, left: 4, bottom: 0 }}>
                <CartesianGrid stroke="var(--hairline)" vertical={false} />
                <XAxis dataKey="time" tickFormatter={(time) => new Date(time).toLocaleDateString("en-IN", { day: "numeric", month: "short" })} stroke="var(--mute)" tickLine={false} fontSize={12} minTickGap={32} />
                <YAxis tickFormatter={(value) => inr(value, 0)} stroke="var(--mute)" tickLine={false} axisLine={false} fontSize={12} width={64} domain={["auto", "auto"]} />
                <Tooltip formatter={(value: number, nameType) => [inrFull(value), nameType === "current" ? "Worth" : "Put in"]} labelFormatter={(time) => fmtDate(String(time))} contentStyle={{ background: "var(--surface)", border: "1px solid var(--hairline)", borderRadius: "var(--radius-sm)" }} />
                <Area type="monotone" dataKey="current" stroke="var(--d-b)" fill="var(--d-b)" fillOpacity={0.12} strokeWidth={2} />
                <Area type="monotone" dataKey="invested" stroke="var(--d-invested)" fill="none" strokeDasharray="4 4" strokeWidth={1.5} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        )}
      </div>

      <div className="panel">
        <h2>Put in by month</h2>
        {monthly.length === 0 ? (
          <p className="mute">Shows up once a sync finds new money in a fund or stock.</p>
        ) : (
          <div style={{ width: "100%", height: 220 }}>
            <ResponsiveContainer>
              <BarChart data={monthly} margin={{ top: 8, right: 8, left: 4, bottom: 0 }}>
                <CartesianGrid stroke="var(--hairline)" vertical={false} />
                <XAxis dataKey="label" stroke="var(--mute)" tickLine={false} fontSize={12} />
                <YAxis tickFormatter={(value) => inr(value, 0)} stroke="var(--mute)" tickLine={false} axisLine={false} fontSize={12} width={60} />
                <Tooltip formatter={(value: number) => [inrFull(value), "Net put in"]} contentStyle={{ background: "var(--surface)", border: "1px solid var(--hairline)", borderRadius: "var(--radius-sm)" }} />
                <Bar dataKey="amount" fill="var(--d-b)" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </div>

      <WithdrawalHistory />

      <div className="panel">
        <h2>Recent changes</h2>
        {changes.length === 0 ? (
          <p className="mute">Each sync compares every fund and stock with the last one. New money, withdrawals and exits will show here.</p>
        ) : (
          <div className="scroll">
            <table className="log-table">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Holding</th>
                  <th>Type</th>
                  <th className="num">Amount</th>
                </tr>
              </thead>
              <tbody>
                {changes.map((change) => (
                  <tr key={`${change.at}-${change.kind}-${change.instrument_id}-${change.broker ?? ""}`}>
                    <td className="nowrap">{fmtDate(change.at)}</td>
                    <td>
                      {change.kind === "mf" ? splitName(change.name).short : change.name} <span className="small mute">· {change.kind === "mf" ? "Fund" : "Stock"}</span>
                      {isBrokerId(change.broker) && (
                        <>
                          {" "}
                          <BrokerPills parts={[{ broker: change.broker }]} />
                        </>
                      )}
                    </td>
                    <td className="mute">{change.type === "invest" ? "Put in" : change.type === "withdraw" ? "Taken out" : "Exited"}</td>
                    <td className="num">
                      {Number(change.amount) >= 0 ? "+" : ""}
                      {inrFull(Number(change.amount))}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );

  return (
    <PageTabs
      label="History"
      tabs={[
        { key: "sips", label: "SIPs", content: sipsTab },
        { key: "money", label: "Money in and out", content: moneyTab },
      ]}
    />
  );
}
