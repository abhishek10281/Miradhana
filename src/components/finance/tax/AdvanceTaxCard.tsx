"use client";

import { inrFull } from "@/lib/format";
import { TAX_RULES, type TaxYearEstimate } from "@/lib/incomeTax";

/** "15 Dec 2026" */
const dateLabel = (iso: string) => new Date(`${iso}T00:00:00`).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });

/**
 * Tax → advance tax: the four instalment dates, how much should be
 * paid by each (of the tax left after TDS), and whether you're paid up, short
 * or not there yet.
 */
export function AdvanceTaxCard({ estimate }: { estimate: TaxYearEstimate }) {
  return (
    <section className="panel" aria-labelledby="advance-h">
      <div className="panel-head">
        <h2 id="advance-h">Advance tax</h2>
        <span className="small mute">{estimate.advanceTaxApplies ? `on ${inrFull(estimate.afterTds)} after TDS` : "not needed"}</span>
      </div>
      {!estimate.advanceTaxApplies ? (
        <p className="small">
          Tax after TDS is under {inrFull(TAX_RULES.advanceTaxThreshold)}, so no advance tax is due; anything left is paid as self-assessment tax before you file.
        </p>
      ) : (
        <table className="tax-table">
          <thead>
            <tr>
              <th>Due by</th>
              <th className="num">Paid by then</th>
              <th className="num">Status</th>
            </tr>
          </thead>
          <tbody>
            {estimate.instalments.map((instalment) => (
              <tr key={instalment.due}>
                <td>{dateLabel(instalment.due)}</td>
                <td className="num">{inrFull(instalment.dueByDate)}</td>
                <td className="num">{instalment.short === 0 ? <span className="gain">paid up</span> : instalment.passed ? <span className="loss">{inrFull(instalment.short)} short</span> : <span className="mute">{inrFull(instalment.short)} to go</span>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <p className="small mute" style={{ marginTop: 12 }}>
        Cumulative 15%, 45%, 75% and 100% of the tax after TDS. A missed instalment costs 1% a month interest on the shortfall; tax on capital gains booked during the year only needs paying from the next instalment after the sale.
      </p>
    </section>
  );
}
