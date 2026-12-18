"use client";

import { useState } from "react";
import { fmtDate, inrFull, signedInr } from "@/lib/format";
import { toneOf } from "@/lib/colors";
import { TAX } from "@/lib/insights";
import type { YearGains } from "@/lib/stockTrades";

/** Stocks → realised gains by financial year: short- and long-term per sale (FIFO), with the tax on stocks alone. */
export function RealisedGains({ years }: { years: YearGains[] }) {
  const [openYear, setOpenYear] = useState<string | null>(null);
  return (
    <section className="panel section" aria-labelledby="realised-h">
      <div className="panel-head">
        <h2 id="realised-h">Realised gains by financial year</h2>
        <span className="small mute">first in, first out</span>
      </div>
      {!years.length ? (
        <div className="empty">
          <strong>No sales yet</strong>When the imported trades include a sale, its gain shows here split into short- and long-term.
        </div>
      ) : (
        <div className="scroll">
          <table className="cards-sm">
            <thead>
              <tr>
                <th>Year</th>
                <th className="num">Sold for</th>
                <th className="num">Cost</th>
                <th className="num">Short-term</th>
                <th className="num">Long-term</th>
                <th className="num">Tax, stocks alone</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {years.map((year) => (
                <YearRows key={year.fy} year={year} open={openYear === year.fy} onToggle={() => setOpenYear(openYear === year.fy ? null : year.fy)} />
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="small mute" style={{ marginTop: 12 }}>
        Short-term (held {TAX.longTermMonths} months or less) at {TAX.stcgRate}%; long-term at {TAX.ltcgRate}% above {inrFull(TAX.ltcgExemption)} a year, an allowance shared with equity funds. Short-term losses are set off against gains first. Rates are today&apos;s (in force since 23 July 2024; earlier sales were taxed at 15% and 10% above ₹1 L). Shares bought and sold on the same day are intraday business income at your slab rate and are left out of the tax here. Purchases before 1 Feb 2018 use the actual cost, without grandfathering.
      </p>
    </section>
  );
}

function YearRows({ year, open, onToggle }: { year: YearGains; open: boolean; onToggle: () => void }) {
  const tax = year.shortTermTax + year.longTermTax;
  return (
    <>
      <tr>
        <td>
          <b>FY {year.fy}</b>
          <div className="small mute">
            {year.sales} sale{year.sales === 1 ? "" : "s"}
            {year.intradayGain ? ` · intraday ${signedInr(year.intradayGain)}` : ""}
          </div>
        </td>
        <td className="num" data-hide-sm>{inrFull(year.proceeds)}</td>
        <td className="num" data-hide-sm>{inrFull(year.cost)}</td>
        <td className="num" style={toneOf(year.shortTermGain)}>
          <span className="small mute" data-show-sm>Short </span>
          {signedInr(year.shortTermGain)}
        </td>
        <td className="num" style={toneOf(year.longTermGain)}>
          <span className="small mute" data-show-sm>Long </span>
          {signedInr(year.longTermGain)}
        </td>
        <td className="num">
          <span className="small mute" data-show-sm>Tax </span>
          {inrFull(tax)}
          {year.lossCarriedForward > 0 && <div className="small mute">{inrFull(year.lossCarriedForward)} loss to carry forward</div>}
        </td>
        <td className="num">
          <button type="button" className="btn ghost sm" onClick={onToggle} aria-expanded={open}>
            {open ? "Hide sales" : "Sales"}
          </button>
        </td>
      </tr>
      {year.unmatchedQuantity > 0 && (
        <tr>
          <td colSpan={7} className="small" style={{ color: "var(--warn)" }}>
            {year.unmatchedQuantity} shares sold this year have no purchase in the imported trades, so their gain isn&apos;t counted. Import older tradebooks.
          </td>
        </tr>
      )}
      {open &&
        year.saleList.map((sale) => (
          <tr key={`${sale.symbol}-${sale.soldOn}`} className="subrow">
            <td>
              <span style={{ fontWeight: 600 }}>{sale.symbol}</span>
              <div className="small mute">
                {sale.quantity} sold {fmtDate(sale.soldOn)} at ₹{sale.salePrice.toLocaleString("en-IN", { maximumFractionDigits: 2 })}
              </div>
              <div className="small mute">
                {sale.matched.map((matched) => `${matched.quantity} bought ${fmtDate(matched.boughtOn)} (${matched.longTerm ? "long" : "short"}, ${matched.heldDays} days)`).join(" · ")}
              </div>
            </td>
            <td className="num" data-hide-sm>{inrFull(sale.proceeds)}</td>
            <td className="num" data-hide-sm>{inrFull(sale.cost)}</td>
            <td className="num" style={toneOf(sale.shortTermGain)} data-hide-sm={sale.shortTermGain ? undefined : true}>
              <span className="small mute" data-show-sm>Short </span>
              {sale.shortTermGain ? signedInr(sale.shortTermGain) : "—"}
            </td>
            <td className="num" style={toneOf(sale.longTermGain)} data-hide-sm={sale.longTermGain ? undefined : true}>
              <span className="small mute" data-show-sm>Long </span>
              {sale.longTermGain ? signedInr(sale.longTermGain) : "—"}
            </td>
            <td data-hide-sm />
            <td data-hide-sm />
          </tr>
        ))}
    </>
  );
}
