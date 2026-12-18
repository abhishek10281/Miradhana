"use client";

import { fmtDate, inrFull, signedInr, signedPct } from "@/lib/format";
import { toneOf } from "@/lib/colors";
import { MIN_XIRR_DAYS } from "@/lib/insights";
import type { TradeReturn } from "@/lib/stockTrades";

const xirrText = (row: TradeReturn) => (row.xirr === null ? (row.days < MIN_XIRR_DAYS ? `after ${MIN_XIRR_DAYS} days` : "—") : signedPct(row.xirr * 100, 1));

/** Stocks → returns since the first imported trade: money put in, taken out, value today and XIRR per stock. */
export function TradeReturns({ perStock, overall }: { perStock: TradeReturn[]; overall: TradeReturn | null }) {
  const rows = [...perStock].sort((left, right) => right.putIn - left.putIn);
  return (
    <section className="panel" aria-labelledby="returns-h">
      <div className="panel-head">
        <h2 id="returns-h">Returns since your first trade</h2>
        <span className="small mute">{overall ? `since ${fmtDate(overall.since)}` : ""}</span>
      </div>
      {overall && (
        <p style={{ margin: "0 0 12px" }}>
          <b>{inrFull(overall.putIn)}</b> <span className="mute">put in, {inrFull(overall.takenOut)} taken out, worth {inrFull(overall.valueNow ?? 0)} today:</span>{" "}
          <b style={toneOf(overall.gain ?? 0)}>{signedInr(overall.gain ?? 0)}</b> <span className="mute">({xirrText(overall)} a year)</span>
        </p>
      )}
      <div className="scroll">
        <table className="cards-sm">
          <thead>
            <tr>
              <th>Stock</th>
              <th className="num">Put in</th>
              <th className="num">Taken out</th>
              <th className="num">Worth today</th>
              <th className="num">Gain</th>
              <th className="num">XIRR</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.symbol}>
                <td>
                  <span style={{ fontWeight: 600 }}>{row.symbol}</span>
                  <div className="small mute">
                    {inrFull(row.putIn)} put in{row.valueNow === 0 ? " · sold out" : ""}
                  </div>
                </td>
                <td className="num" data-hide-sm>{inrFull(row.putIn)}</td>
                <td className="num" data-hide-sm>{row.takenOut ? inrFull(row.takenOut) : "—"}</td>
                <td className="num" data-hide-sm>{row.valueNow === null ? "no price" : inrFull(row.valueNow)}</td>
                <td className="num" style={toneOf(row.gain ?? 0)}>{row.gain === null ? "—" : signedInr(row.gain)}</td>
                <td className="num" style={toneOf(row.xirr ?? 0)}>
                  <span className="small mute" data-show-sm>XIRR </span>
                  {xirrText(row)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="small mute" style={{ marginTop: 12 }}>Every buy counts as money put in on its date and every sale as money back; shares still held count at today&apos;s price. Dividends aren&apos;t included.</p>
    </section>
  );
}
