"use client";

import { inrFull, signedInr } from "@/lib/format";
import { TAX_RULES, type CapitalGains } from "@/lib/incomeTax";
import type { TaxGains } from "@/lib/useTaxGains";

/** The rows of the gains table: bucket, label and how it's taxed. */
const ROWS: { key: keyof CapitalGains; label: string; rate: string }[] = [
  { key: "equityShortTerm", label: "Equity, short-term", rate: "20%" },
  { key: "equityLongTerm", label: "Equity, long-term", rate: "12.5% above ₹1.25 L" },
  { key: "otherLongTerm", label: "Other long-term", rate: "12.5%" },
  { key: "atSlabRate", label: "Taxed at your slab", rate: "slab" },
  { key: "intraday", label: "Intraday shares", rate: "slab" },
];

/**
 * Tax → this year's capital gains: from the equity tradebook and
 * the saved fund orders (oldest units first), by how each is taxed, with the
 * tax-free long-term room left and anything that makes the figures incomplete.
 */
export function CapitalGainsCard({ taxGains, bookedElsewhere, fy }: { taxGains: TaxGains; bookedElsewhere: number; fy: string }) {
  const stocks: CapitalGains = { equityShortTerm: taxGains.stocks.shortTerm, equityLongTerm: taxGains.stocks.longTerm, otherLongTerm: 0, atSlabRate: 0, intraday: taxGains.stocks.intraday };
  const funds = taxGains.funds.gains;
  const longTermBooked = Math.max(0, taxGains.gains.equityLongTerm + bookedElsewhere);
  const room = Math.max(0, TAX_RULES.equityLongTermExemption - longTermBooked);
  const rows = ROWS.filter((row) => stocks[row.key] || funds[row.key] || row.key.startsWith("equity"));
  return (
    <section className="panel" aria-labelledby="gains-h">
      <div className="panel-head">
        <h2 id="gains-h">Capital gains this year</h2>
        <span className="small mute">FY {fy}, booked so far</span>
      </div>
      <table className="tax-table">
        <thead>
          <tr>
            <th>Gain</th>
            <th className="num">Stocks</th>
            <th className="num">Funds</th>
            <th className="num">Taxed at</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.key}>
              <td>{row.label}</td>
              <td className="num">{stocks[row.key] ? signedInr(stocks[row.key]) : "—"}</td>
              <td className="num">{funds[row.key] ? signedInr(funds[row.key]) : "—"}</td>
              <td className="num mute">{row.rate}</td>
            </tr>
          ))}
          {bookedElsewhere > 0 && (
            <tr>
              <td>Equity long-term, booked elsewhere</td>
              <td className="num" colSpan={2}>
                {signedInr(bookedElsewhere)}
              </td>
              <td className="num mute">12.5% above ₹1.25 L</td>
            </tr>
          )}
        </tbody>
      </table>
      <p className="small" style={{ marginTop: 12 }}>
        <b>{inrFull(room)}</b> of the {inrFull(TAX_RULES.equityLongTermExemption)} tax-free long-term equity gains left this year.
      </p>
      <ul className="plain small mute tax-notes">
        {!taxGains.haveStockTrades && <li>No equity tradebook imported: stock gains show as none. Import it on Stocks.</li>}
        {!taxGains.haveFundOrders && <li>No fund orders saved: fund redemptions show as none. Import the Console tradebook in History.</li>}
        {taxGains.funds.unmatchedUnits > 0 && <li>{taxGains.funds.unmatchedUnits.toFixed(3)} fund units sold this year have no purchase on record (older history not imported); their gain is left out.</li>}
        {taxGains.stocks.unmatchedQuantity > 0 && <li>{taxGains.stocks.unmatchedQuantity} shares sold this year have no purchase in the tradebook; their gain is left out.</li>}
        {taxGains.funds.assumedEquity.length > 0 && <li>Treated as equity (sold in full, so Kite no longer gives the type): {taxGains.funds.assumedEquity.join(", ")}.</li>}
      </ul>
    </section>
  );
}
