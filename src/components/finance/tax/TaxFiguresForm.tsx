"use client";

import type { OldRegimeDeductions, TaxInputs } from "@/lib/incomeTax";
import { inrFull } from "@/lib/format";
import { MoneyField } from "./MoneyField";

/**
 * Tax → "Your figures": what Miradhana can't see, typed from Form 16,
 * AIS or your own records. Saved to your account per financial year. With
 * salary slips added, gross salary and salary TDS come from the slips, so the
 * salary field is replaced by the slips' total and TDS here is the other TDS.
 */
export function TaxFiguresForm({
  inputs,
  onChange,
  bookedElsewhere,
  onBookedElsewhere,
  salaryFromSlips,
}: {
  inputs: TaxInputs;
  onChange: (inputs: TaxInputs) => void;
  /** long-term equity gains booked outside Miradhana's records this year */
  bookedElsewhere: number;
  onBookedElsewhere: (amount: number) => void;
  /** the year's gross salary from salary slips, or null when there are none */
  salaryFromSlips: number | null;
}) {
  const set = (changes: Partial<TaxInputs>) => onChange({ ...inputs, ...changes });
  const setDeduction = (changes: Partial<OldRegimeDeductions>) => onChange({ ...inputs, deductions: { ...inputs.deductions, ...changes } });
  return (
    <>
      <p className="small mute tax-form-group">Income</p>
      <div className="tax-form">
        {salaryFromSlips === null ? (
          <MoneyField label="Gross salary ₹" value={inputs.grossSalary} onChange={(grossSalary) => set({ grossSalary })} hint="before any deduction: Form 16 or AIS, or add salary slips" />
        ) : (
          <div className="field tax-field">
            <span>Gross salary</span>
            <strong>{inrFull(salaryFromSlips)}</strong>
            <small className="mute">from your salary slips</small>
          </div>
        )}
        <MoneyField label="Interest and other income ₹" value={inputs.interest} onChange={(interest) => set({ interest })} hint="savings, FDs, bonds" />
        <MoneyField label="Dividends ₹" value={inputs.dividends} onChange={(dividends) => set({ dividends })} />
        <MoneyField label="Long-term equity gains booked elsewhere ₹" value={bookedElsewhere} onChange={onBookedElsewhere} hint="not in your fund orders or tradebook" />
      </div>
      <p className="small mute tax-form-group">Tax paid</p>
      <div className="tax-form">
        <MoneyField
          label={salaryFromSlips === null ? "TDS this year ₹" : "Other TDS ₹"}
          value={inputs.tdsPaid}
          onChange={(tdsPaid) => set({ tdsPaid })}
          hint={salaryFromSlips === null ? "salary, interest, dividends: Form 16 and AIS" : "interest, dividends: salary TDS comes from your slips"}
        />
        <MoneyField label="Advance tax paid ₹" value={inputs.advanceTaxPaid} onChange={(advanceTaxPaid) => set({ advanceTaxPaid })} />
      </div>
      <p className="small mute tax-form-group">Deductions</p>
      <div className="tax-form">
        <MoneyField label="Employer NPS ₹" value={inputs.employerNps} onChange={(employerNps) => set({ employerNps })} hint="80CCD(2): both regimes" />
        <MoneyField label="80C ₹" value={inputs.deductions.section80C} onChange={(section80C) => setDeduction({ section80C })} hint={salaryFromSlips === null ? "old regime, up to ₹1.5 L" : "old regime, besides PF from your slips; up to ₹1.5 L in all"} />
        <MoneyField label="80D health insurance ₹" value={inputs.deductions.section80D} onChange={(section80D) => setDeduction({ section80D })} hint="old regime" />
        <MoneyField label="Own NPS ₹" value={inputs.deductions.npsOwn} onChange={(npsOwn) => setDeduction({ npsOwn })} hint="old regime, up to ₹50,000" />
        <MoneyField label="Home loan interest ₹" value={inputs.deductions.homeLoanInterest} onChange={(homeLoanInterest) => setDeduction({ homeLoanInterest })} hint="old regime, up to ₹2 L" />
        <MoneyField label="HRA exemption ₹" value={inputs.deductions.hraExemption} onChange={(hraExemption) => setDeduction({ hraExemption })} hint="old regime" />
      </div>
    </>
  );
}
