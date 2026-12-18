"use client";

import { fmtDate, inrFull, signedInr } from "@/lib/format";
import { toneOf } from "@/lib/colors";
import { lotViews, type StockLedger } from "@/lib/stockTrades";

const price = (amount: number) => `₹${amount.toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;

/** Stocks → lots per stock: buy date, holding period, days until long-term and gain per lot at today's price. */
export function StockLots({ ledgers, prices, today }: { ledgers: StockLedger[]; prices: Record<string, number>; today: string }) {
  const held = ledgers.filter((ledger) => ledger.openQuantity > 0);
  return (
    <section className="panel section" aria-labelledby="lots-h">
      <div className="panel-head">
        <h2 id="lots-h">Lots you hold</h2>
        <span className="small mute">oldest first: the order they&apos;d be sold in</span>
      </div>
      {!held.length ? (
        <div className="empty">
          <strong>No open lots</strong>Every share in the imported trades has been sold.
        </div>
      ) : (
        <div className="stack">
          {held.map((ledger) => {
            const lastPrice = prices[ledger.symbol] ?? null;
            const lots = lotViews(ledger, lastPrice, today);
            const gain = lastPrice ? lots.reduce((total, lot) => total + (lot.gain ?? 0), 0) : null;
            const longTermShares = lots.filter((lot) => lot.longTerm).reduce((total, lot) => total + lot.quantity, 0);
            const nextLongTerm = lots.find((lot) => !lot.longTerm);
            return (
              <details key={ledger.symbol} className="lots">
                <summary>
                  <span className="lots-title">{ledger.symbol}</span>
                  <span className="small mute">
                    {ledger.openQuantity} shares · {inrFull(ledger.openCost)} put in
                    {gain !== null && (
                      <>
                        {" · "}
                        <span style={toneOf(gain)}>{signedInr(gain)}</span>
                      </>
                    )}
                  </span>
                  <span className="small mute lots-when">
                    {longTermShares === ledger.openQuantity ? "all long-term" : longTermShares ? `${longTermShares} long-term` : "all short-term"}
                    {nextLongTerm ? `; next lot long-term in ${nextLongTerm.daysToLongTerm} days` : ""}
                  </span>
                </summary>
                <div className="scroll">
                  <table className="cards-sm lots-table">
                    <thead>
                      <tr>
                        <th>Bought</th>
                        <th className="num">Shares</th>
                        <th className="num">Buy price</th>
                        <th className="num">Put in</th>
                        <th className="num">Held</th>
                        <th className="num">Long-term</th>
                        <th className="num">Gain today</th>
                      </tr>
                    </thead>
                    <tbody>
                      {lots.map((lot) => (
                        <tr key={`${lot.tradeKey}-${lot.boughtOn}`}>
                          <td>
                            {fmtDate(lot.boughtOn)}
                            <div className="small mute" data-show-sm>
                              {lot.quantity} at {price(lot.price)} · {inrFull(lot.cost)}
                            </div>
                          </td>
                          <td className="num" data-hide-sm>{lot.quantity}</td>
                          <td className="num" data-hide-sm>{price(lot.price)}</td>
                          <td className="num" data-hide-sm>{inrFull(lot.cost)}</td>
                          <td className="num" data-hide-sm>{lot.heldDays} days</td>
                          <td className="num">{lot.longTerm ? <span className="badge link">long-term</span> : <span className="badge est">in {lot.daysToLongTerm} days</span>}</td>
                          <td className="num" style={toneOf(lot.gain ?? 0)}>
                            <span className="small mute" data-show-sm>Gain </span>
                            {lot.gain === null ? "no price" : signedInr(lot.gain)}
                          </td>
                          <td className="small mute" data-show-sm style={{ textAlign: "right" }}>
                            {lot.longTerm ? `since ${fmtDate(lot.longTermFrom)}` : `from ${fmtDate(lot.longTermFrom)}`}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </details>
            );
          })}
        </div>
      )}
      <p className="small mute" style={{ marginTop: 12 }}>
        A lot turns long-term the day after it has been held 12 months. Selling uses up the oldest shares first, so a newer lot can&apos;t be sold on its own.
      </p>
    </section>
  );
}
