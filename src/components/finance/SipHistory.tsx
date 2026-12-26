"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { fmtDate, fmtMonth, inr, inrFull } from "@/lib/format";
import { fyOf } from "@/lib/insights";
import { parseTradebook, type FundYear } from "@/lib/sipHistory";
import { splitName } from "@/lib/fundInsights";
import { Stat } from "@/components/ui";

interface YearData {
  configured: boolean;
  error?: string;
  fy: string;
  months: string[];
  funds: FundYear[];
  totals: Record<string, number>;
  total: number;
  usesLog: boolean;
  years: string[];
  coverage: { firstOrder: string | null; importedUpTo: string | null; trackingSince: string | null; capturingSince: string | null };
}

/** History → SIPs by financial year: fund × month grid, with tradebook import for past months. */
export function SipHistory() {
  const [fy, setFy] = useState(fyOf());
  const [yearData, setYearData] = useState<YearData | null>(null);
  const [loading, setLoading] = useState(true);
  const [message, setMsg] = useState<{ text: string; bad?: boolean } | null>(null);
  const file = useRef<HTMLInputElement>(null);

  const load = useCallback(async (year: string) => {
    setLoading(true);
    const response = await fetch(`/api/finance/sip-history?fy=${year}`, { cache: "no-store" }).catch(() => null);
    setYearData(response ? await response.json().catch(() => null) : null);
    setLoading(false);
  }, []);
  useEffect(() => {
    void load(fy);
  }, [fy, load]);

  const onFile = async (upload?: File) => {
    if (!upload) return;
    if (upload.size > 10_000_000) return setMsg({ text: "That file is over 10 MB. Export one financial year at a time.", bad: true });
    const tradebook = parseTradebook(await upload.text());
    if (file.current) file.current.value = "";
    if (tradebook.error) return setMsg({ text: tradebook.error, bad: true });
    if (!tradebook.orders.length) return setMsg({ text: "No mutual fund trades in that file.", bad: true });
    const response = await fetch("/api/finance/sip-history/import", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ orders: tradebook.orders }) }).catch(() => null);
    const result = response ? await response.json().catch(() => ({})) : {};
    if (!response?.ok) return setMsg({ text: result.error ?? "Couldn't import. Try again.", bad: true });
    setMsg({ text: `Imported ${result.imported} orders${tradebook.skipped ? `, skipped ${tradebook.skipped} lines that weren't fund trades` : ""}. Orders Miradhana already had were left as they were.` });
    void load(fy);
  };

  const coverage = yearData?.coverage;
  return (
    <section className="panel" aria-labelledby="sipfy-h">
      <div className="panel-head">
        <h2 id="sipfy-h">SIPs by financial year</h2>
        <label className="row small" style={{ gap: 8, alignItems: "center" }}>
          Year
          <select value={fy} onChange={(event) => setFy(event.target.value)} aria-label="Financial year">
            {[...new Set([fyOf(), ...(yearData?.years ?? [])])].map((year) => (
              <option key={year} value={year}>
                FY {year}
              </option>
            ))}
          </select>
        </label>
      </div>

      {loading && !yearData ? (
        <p className="mute">Loading…</p>
      ) : !yearData || yearData.configured === false ? (
        <p className="mute">SIP history needs the database, which isn&apos;t set up yet.</p>
      ) : yearData.error ? (
        <p className="notice bad">{yearData.error}</p>
      ) : (
        <>
          <div className="figs tint tint-purple" style={{ marginBottom: 16 }}>
            <Stat label={`Put in, FY ${yearData.fy}`} value={inrFull(yearData.total)} sub={`${yearData.funds.length} funds`} />
            <Stat label="Running SIPs" value={String(yearData.funds.filter((fund) => fund.looksLikeSip).length)} sub="bought in 3 or more months" />
            <Stat label="Missed months" value={String(yearData.funds.reduce((total, fund) => total + fund.missed.length, 0))} sub="no instalment seen" />
          </div>

          {yearData.funds.length === 0 ? (
            <div className="empty">
              <strong>Nothing for FY {yearData.fy} yet</strong>Import your Console tradebook below to fill in past months.
            </div>
          ) : (
            <div className="scroll">
              <table className="sipfy">
                <thead>
                  <tr>
                    <th>Fund</th>
                    {yearData.months.map((month) => (
                      <th key={month} className="num">
                        {fmtMonth(month, true)}
                      </th>
                    ))}
                    <th className="num">Total</th>
                  </tr>
                </thead>
                <tbody>
                  {yearData.funds.map((fund) => (
                    <tr key={fund.fund_id}>
                      <td>
                        <span className="fund-name">{splitName(fund.name).short}</span>
                        <div className="small mute">{fund.looksLikeSip ? `SIP · usually ${inr(fund.usual ?? 0)}` : "one-off"}</div>
                      </td>
                      {yearData.months.map((month) => {
                        const cell = fund.cells[month];
                        const missed = fund.missed.includes(month);
                        return (
                          <td key={month} className={`num${missed ? " missed" : ""}${cell?.source === "log" ? " fromlog" : ""}`} title={cell ? `${inrFull(cell.amount)}${cell.nav ? ` at NAV ₹${cell.nav.toFixed(2)}` : ""}${cell.count > 1 ? ` · ${cell.count} orders` : ""}${cell.source === "log" ? " · from Miradhana's money-in log" : ""}` : missed ? "No instalment this month" : undefined}>
                            {cell ? inr(cell.amount) : missed ? "missed" : ""}
                          </td>
                        );
                      })}
                      <td className="num">
                        <b>{inr(fund.total)}</b>
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="tot">
                    <td>Total</td>
                    {yearData.months.map((month) => (
                      <td key={month} className="num">
                        {yearData.totals[month] ? inr(yearData.totals[month]) : ""}
                      </td>
                    ))}
                    <td className="num">{inr(yearData.total)}</td>
                  </tr>
                </tfoot>
              </table>
            </div>
          )}

          <div className="sipfy-legend small mute">
            <span>
              <i className="missed" /> no instalment that month
            </span>
            {yearData.usesLog && (
              <span>
                <i className="fromlog" /> from Miradhana&apos;s money-in log (amount only)
              </span>
            )}
          </div>
        </>
      )}

      <div className="sipfy-import">
        <div>
          <b>Fill in past months</b>
          <p className="small mute" style={{ margin: "2px 0 0", maxWidth: "70ch" }}>
            In Zerodha Console, open Reports → Tradebook, choose Mutual funds and a financial year, and download the CSV. Import it here; orders Miradhana already has aren&apos;t counted twice.
            {coverage?.capturingSince ? ` New instalments are captured automatically since ${fmtDate(coverage.capturingSince)} when you sync with your own Kite app.` : " With your own Kite app connected, new instalments are captured automatically from now on (Kite keeps the last 7 days, so open Miradhana at least weekly)."}
          </p>
        </div>
        <label className="btn" style={{ cursor: "pointer" }}>
          Import tradebook CSV
          <input ref={file} type="file" accept=".csv,text/csv" hidden onChange={(event) => onFile(event.target.files?.[0])} />
        </label>
      </div>
      {message && (
        <p className={`notice ${message.bad ? "bad" : "ok"}`} role="status">
          {message.text}
        </p>
      )}
    </section>
  );
}
