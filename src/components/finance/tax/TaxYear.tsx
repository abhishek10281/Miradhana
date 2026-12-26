"use client";

import { useMemo, useState } from "react";
import { AppLink } from "@/components/AppLink";
import { PageTabs } from "@/components/PageTabs";
import { useFunds, useSettings } from "@/lib/store";
import { usePortfolio } from "@/lib/portfolio";
import { inr, inrFull, signedInr, todayISO } from "@/lib/format";
import { fyOf, isElss } from "@/lib/insights";
import { EMPTY_TAX_INPUTS, TAX_RULES, estimateTaxYear, type RegimeTax } from "@/lib/incomeTax";
import { useTaxGains } from "@/lib/useTaxGains";
import { Stat } from "@/components/ui";
import { CapitalGainsCard } from "./CapitalGainsCard";
import { AdvanceTaxCard } from "./AdvanceTaxCard";
import { TaxFiguresForm } from "./TaxFiguresForm";
import { SalarySlipsCard } from "./SalarySlipsCard";
import { salaryYear, withSalarySlips } from "@/lib/salarySlips";

/** "15 Mar 2027" */
const dateLabel = (iso: string) => new Date(`${iso}T00:00:00`).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });

/** The working for one regime, line by line, ending in the year's tax. */
function Working({ tax }: { tax: RegimeTax }) {
  const lines = [
    ...tax.working,
    { label: "Tax at slab rates", amount: tax.slabTax },
    ...(tax.rebate ? [{ label: "87A rebate (slab tax only)", amount: -tax.rebate }] : []),
    ...(tax.gainsTax ? [{ label: "Tax on capital gains", amount: tax.gainsTax }] : []),
    ...(tax.surcharge ? [{ label: "Surcharge", amount: tax.surcharge }] : []),
    { label: "Health and education cess (4%)", amount: tax.cess },
  ].map((line, position) => ({ ...line, key: `${position}:${line.label}` }));
  return (
    <table className="tax-table">
      <tbody>
        {lines.map((line) => (
          <tr key={line.key}>
            <td>{line.label}</td>
            <td className="num">{line.amount < 0 ? signedInr(line.amount) : inrFull(line.amount)}</td>
          </tr>
        ))}
        <tr className="tax-total">
          <td>Tax for the year</td>
          <td className="num">{inrFull(tax.total)}</td>
        </tr>
      </tbody>
    </table>
  );
}

/**
 * Tax: an estimate of this financial year's income tax under both
 * regimes, from Miradhana's own records (gains from the equity tradebook and
 * fund orders), your salary slips (each employer and the months it covers)
 * and the figures you type from Form 16 or AIS (other income, deductions,
 * other TDS, advance tax). Shows what's paid and still due,
 * the advance tax schedule, this year's capital gains with the tax-free
 * room left, and the working. An estimate, not a filing.
 */
export function TaxYear() {
  const fy = fyOf();
  const today = todayISO();
  const saved = useSettings((state) => state.taxYears[fy]);
  // Settings saved before salary slips existed have no slips list.
  const settings = useMemo(() => (saved ? { ...saved, slips: saved.slips ?? [] } : { inputs: EMPTY_TAX_INPUTS, regime: null, slips: [] }), [saved]);
  const setTaxYear = useSettings((state) => state.setTaxYear);
  const bookedElsewhere = useSettings((state) => state.bookedGains[fy] ?? 0);
  const setBookedGains = useSettings((state) => state.setBookedGains);
  const taxGains = useTaxGains(fy);
  const funds = useFunds();
  const portfolio = usePortfolio();

  const gains = useMemo(() => ({ ...taxGains.gains, equityLongTerm: taxGains.gains.equityLongTerm + bookedElsewhere }), [taxGains.gains, bookedElsewhere]);
  const salary = useMemo(() => salaryYear(settings.slips, fy), [settings.slips, fy]);
  const inputs = useMemo(() => withSalarySlips(settings.inputs, salary), [settings.inputs, salary]);
  const estimate = useMemo(() => estimateTaxYear(inputs, gains, today, settings.regime ?? undefined), [inputs, gains, today, settings.regime]);
  const regimeShown = estimate.chosen.regime;
  const nextInstalment = estimate.instalments.find((instalment) => !instalment.passed);
  const unrealisedEquity = funds.filter((fund) => fund.category === "Equity").reduce((total, fund) => total + fund.current - fund.invested, 0) + portfolio.stocks.reduce((total, stock) => total + stock.current - stock.invested, 0);
  const elssFunds = funds.filter((fund) => isElss(fund.name));
  const rulesForThisYear = fy === TAX_RULES.fy;
  // "Your figures" starts open while there's no salary yet, then stays as the person leaves it (typing a salary mustn't close it).
  const [figuresOpen, setFiguresOpen] = useState(() => inputs.grossSalary === 0);

  const estimateTab = (
    <>
      <section className="panel" aria-labelledby="tax-year-h">
        <div className="panel-head">
          <h2 id="tax-year-h">Tax for FY {fy}</h2>
          <div className="seg" role="group" aria-label="Regime">
            {(["new", "old"] as const).map((regime) => {
              const total = regime === "new" ? estimate.newRegime.total : estimate.oldRegime.total;
              return (
                <button key={regime} type="button" aria-pressed={regimeShown === regime} onClick={() => setTaxYear(fy, { regime })}>
                  {regime === "new" ? "New" : "Old"} regime · {inr(total)}
                  {estimate.lower === regime ? " (lower)" : ""}
                </button>
              );
            })}
          </div>
        </div>
        <p className="small mute" style={{ margin: "0 0 12px" }}>
          An estimate from your records and the figures below; not a tax return. {estimate.lower === "new" ? "The new regime is the default unless you opt out." : "The old regime needs opting into when you file."}
        </p>
        {!rulesForThisYear && <p className="small warn">These are FY {TAX_RULES.fy} rates; FY {fy}&apos;s may differ.</p>}
        {inputs.grossSalary === 0 && (
          <p className="small warn-box">Add your <AppLink href="/tax?tab=slips">salary slips</AppLink>, or your gross salary under &quot;Your figures&quot; (Form 16 Part B, or the salary in your AIS), for a real estimate; until then only your gains and other income are counted.</p>
        )}
        <div className="figs tint tint-blue" style={{ marginTop: 12 }}>
          <Stat label={`Tax for the year (${regimeShown} regime)`} value={inrFull(estimate.chosen.total)} sub={`on ${inr(estimate.chosen.totalIncome)} total income`} />
          <Stat label="Paid so far" value={inrFull(estimate.paid)} sub={`TDS ${inr(inputs.tdsPaid)} · advance ${inr(inputs.advanceTaxPaid)}`} />
          <Stat label={estimate.balance >= 0 ? "Still to pay" : "Refund due"} value={<span className={estimate.balance > 0 ? "warn" : "good"}>{inrFull(Math.abs(estimate.balance))}</span>} sub={estimate.balance > 0 ? "advance or self-assessment tax" : "when you file"} />
          <Stat
            label="Next advance tax"
            value={!estimate.advanceTaxApplies ? "Not needed" : nextInstalment ? inrFull(nextInstalment.short) : "All dates passed"}
            sub={!estimate.advanceTaxApplies ? `tax after TDS under ${inr(TAX_RULES.advanceTaxThreshold)}` : nextInstalment ? `by ${dateLabel(nextInstalment.due)}` : "pay the rest as self-assessment tax"}
          />
        </div>
        {(taxGains.loading || estimate.lossCarriedForward > 0) && (
          <p className="small mute" style={{ margin: "12px 0 0" }}>
            {taxGains.loading ? "Loading gains from your tradebook and fund orders…" : `${inrFull(estimate.lossCarriedForward)} of capital losses carry forward to next year (if you file on time).`}
          </p>
        )}

        <details className="plan-more" open={figuresOpen} onToggle={(event) => setFiguresOpen(event.currentTarget.open)}>
          <summary className="small">Your figures{inputs.grossSalary ? "" : " (needed)"}</summary>
          <TaxFiguresForm
            inputs={settings.inputs}
            onChange={(typed) => setTaxYear(fy, { inputs: typed })}
            bookedElsewhere={bookedElsewhere}
            onBookedElsewhere={(amount) => setBookedGains(fy, amount)}
            salaryFromSlips={salary.gross > 0 ? salary.gross : null}
          />
        </details>
        <details className="plan-more">
          <summary className="small">How it adds up ({regimeShown} regime)</summary>
          <Working tax={estimate.chosen} />
        </details>
        <details className="plan-method">
          <summary className="small">How this is worked out</summary>
          <ul className="small mute">
            <li>Capital gains come from your records: stocks from the imported equity tradebook; funds from your saved orders, each sale matched to the oldest units first. Equity is long-term after 12 months; gold and international funds after 24; debt funds bought from April 2023 are taxed at your slab.</li>
            <li>Salary comes from your salary slips: each slip&apos;s monthly figures times the months it covers, added up across employers. Salary TDS, employer NPS, employee PF (into 80C, old regime) and professional tax (old regime, up to ₹2,500) come from the slips too. Without slips, the gross salary you type is used. Budget salary is take-home pay, so it isn&apos;t used as gross salary.</li>
            <li>Interest, dividends, other deductions, other TDS and advance tax are the figures you type.</li>
            <li>New regime: nil up to ₹4 L, then 5–30%; ₹75,000 standard deduction. Old regime: nil up to ₹2.5 L, then 5/20/30%; ₹50,000 standard deduction with 80C, 80D, own NPS, home loan interest and HRA.</li>
            <li>The 87A rebate (₹60,000 new, ₹12,500 old) only reduces tax at slab rates, never tax on capital gains, and is tested on total income including gains, the cautious reading. Surcharge above ₹50 L has no marginal relief here, so very high incomes are approximate.</li>
            <li>Not yet imported automatically: your AIS (salary, interest, dividends, TDS) and Console&apos;s Tax P&amp;L to cross-check. Check against both before filing.</li>
          </ul>
        </details>
      </section>

      <div className="section">
        <AdvanceTaxCard estimate={estimate} />
      </div>
    </>
  );

  const gainsTab = (
    <>
      <CapitalGainsCard taxGains={taxGains} bookedElsewhere={bookedElsewhere} fy={fy} />

      <section className="panel section" aria-labelledby="unrealised-h">
        <div className="panel-head">
          <h2 id="unrealised-h">Unrealised gains</h2>
          <span className="small mute">not sold yet</span>
        </div>
        {!portfolio.failed && (
          <p className="small">
            Unrealised equity gains: <b className={unrealisedEquity >= 0 ? "gain" : "loss"}>{signedInr(unrealisedEquity)}</b> across equity funds and stocks. Selling units held over 12 months uses the tax-free long-term room first; the lots behind each stock are on Stocks, and each fund&apos;s lots in Insights → Before you sell.
          </p>
        )}
        {elssFunds.length > 0 && (
          <p className="small mute" style={{ marginBottom: 0 }}>
            ELSS funds ({elssFunds.map((fund) => fund.name).join(", ")}): each instalment is locked for 3 years from its purchase date.
          </p>
        )}
      </section>
    </>
  );

  return (
    <PageTabs
      label="Tax"
      tabs={[
        { key: "estimate", label: "Estimate", content: estimateTab },
        { key: "slips", label: "Salary slips", content: <SalarySlipsCard financialYear={fy} slips={settings.slips} year={salary} thisMonth={today.slice(0, 7)} balance={estimate.balance} onChange={(slips) => setTaxYear(fy, { slips })} /> },
        { key: "gains", label: "Gains", content: gainsTab },
      ]}
    />
  );
}
