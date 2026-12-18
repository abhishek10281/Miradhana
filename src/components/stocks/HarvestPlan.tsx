"use client";

import { fmtDate, inrFull } from "@/lib/format";
import { TAX } from "@/lib/insights";
import type { harvestPlan } from "@/lib/stockTrades";

/** Stocks → which long-term lots to sell this year to book gains inside the tax-free allowance. */
export function HarvestPlan({ plan, fy, bookedFromStocks, bookedEntered }: { plan: ReturnType<typeof harvestPlan>; fy: string; bookedFromStocks: number; bookedEntered: number }) {
  return (
    <section className="panel" aria-labelledby="harvest-h">
      <div className="panel-head">
        <h2 id="harvest-h">Book tax-free gains</h2>
        <span className="small mute">FY {fy}</span>
      </div>
      <p style={{ margin: "0 0 12px" }}>
        <b>{inrFull(plan.room)}</b> <span className="mute">of the {inrFull(TAX.ltcgExemption)} long-term allowance is left this year</span>
      </p>
      <p className="small mute" style={{ margin: "0 0 12px" }}>
        After {inrFull(bookedFromStocks)} long-term gains from imported stock sales and {inrFull(bookedEntered)} you entered as already booked in Insights.
      </p>
      {plan.room <= 0 ? (
        <p className="mute">Nothing left to use this year.</p>
      ) : !plan.steps.length ? (
        <p className="mute">No long-term lot is in profit today, so there&apos;s nothing to book.</p>
      ) : (
        <>
          <ul className="plain stack" style={{ gap: 8 }}>
            {plan.steps.map((step) => (
              <li key={step.symbol} className="harvest-step">
                <div>
                  <b>
                    Sell {step.quantity} {step.symbol}
                  </b>
                  <div className="small mute">{step.lots.map((lot) => `${lot.quantity} bought ${fmtDate(lot.boughtOn)}`).join(" · ")}</div>
                </div>
                <span className="num" style={{ color: "var(--accent)" }}>
                  +{inrFull(step.gain)}
                </span>
              </li>
            ))}
          </ul>
          <p className="small" style={{ marginTop: 12 }}>
            Books <b>{inrFull(plan.gain)}</b> of long-term gains with no tax{plan.roomLeft > 0 ? `, leaving ${inrFull(plan.roomLeft)} of the allowance` : ""}. Buying the shares back the same or next day keeps the holding and raises its cost, so later sales pay less tax.
          </p>
        </>
      )}
      <p className="small mute" style={{ marginTop: 12 }}>
        Uses today&apos;s Kite prices; brokerage and charges aren&apos;t included. Miradhana never places orders: sell in Kite if you choose to.
      </p>
    </section>
  );
}
