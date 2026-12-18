"use client";

import { useState } from "react";
import { EMPTY_SLIP_FIGURES, SLIP_FIELDS, financialYearMonths, monthLabel, readSlipText, slipProblem, type SalarySlip, type SlipFigures } from "@/lib/salarySlips";
import { PdfPasswordNeeded, readPdfLines } from "@/lib/readPdfText";
import { MoneyField } from "./MoneyField";

/** Where reading the chosen PDF has got to. */
type ReadState =
  | { step: "idle" }
  | { step: "reading" }
  | { step: "password"; file: File; incorrect: boolean }
  | { step: "done"; fileName: string; found: number; month: string | null }
  | { step: "failed"; message: string };

/**
 * Tax → Salary slips → add or edit one slip: the employer, the
 * months it covers, and its monthly figures. A slip's PDF can fill the
 * figures: it is read on this device (src/lib/readPdfText.ts), never uploaded
 * or kept, and every figure stays editable before saving.
 */
export function SalarySlipForm({
  financialYear,
  initial,
  otherSlips,
  onSave,
  onCancel,
}: {
  financialYear: string;
  /** the slip being edited, or a new one with its suggested months */
  initial: SalarySlip;
  /** the year's other slips, to catch a month added twice at one employer */
  otherSlips: SalarySlip[];
  onSave: (slip: SalarySlip) => void;
  onCancel: () => void;
}) {
  const [slip, setSlip] = useState<SalarySlip>(initial);
  const [readState, setReadState] = useState<ReadState>({ step: "idle" });
  const [password, setPassword] = useState("");
  const [showProblem, setShowProblem] = useState(false);
  const months = financialYearMonths(financialYear);
  const employers = [...new Set(otherSlips.map((other) => other.employer.trim()).filter(Boolean))];
  const problem = slipProblem(slip, financialYear, otherSlips);
  const coveredMonths = months.filter((month) => month >= slip.fromMonth && month <= slip.toMonth).length;

  const setFigure = (key: keyof SlipFigures, amount: number) => setSlip((current) => ({ ...current, [key]: amount }));

  /** Reads the PDF and fills whatever it finds; the employer only when none is typed yet. */
  const readFile = async (file: File, filePassword?: string) => {
    setReadState({ step: "reading" });
    try {
      const lines = await readPdfLines(file, filePassword);
      const read = readSlipText(lines);
      const found = Object.keys(read.figures).length;
      setSlip((current) => ({ ...current, ...EMPTY_SLIP_FIGURES, ...read.figures, employer: current.employer.trim() ? current.employer : (read.employer ?? current.employer) }));
      setPassword("");
      setReadState(found ? { step: "done", fileName: file.name, found, month: read.month } : { step: "failed", message: lines.length ? "No figures could be read from this slip. Type them below." : "This PDF has no text (it may be a scan). Type the figures below." });
    } catch (error) {
      if (error instanceof PdfPasswordNeeded) setReadState({ step: "password", file, incorrect: error.incorrect });
      else setReadState({ step: "failed", message: "This file couldn't be read as a PDF. Type the figures below." });
    }
  };

  return (
    <form
      className="slip-form"
      onSubmit={(event) => {
        event.preventDefault();
        if (problem) setShowProblem(true);
        else onSave({ ...slip, employer: slip.employer.trim() });
      }}
    >
      <div className="tax-form">
        <label className="field tax-field">
          <span>Employer</span>
          <input type="text" aria-label="Employer" list="slip-employers" value={slip.employer} placeholder="Company name" onChange={(event) => setSlip({ ...slip, employer: event.target.value })} />
          <datalist id="slip-employers">
            {employers.map((employer) => (
              <option key={employer} value={employer} />
            ))}
          </datalist>
        </label>
        <label className="field tax-field">
          <span>From</span>
          <select aria-label="First month" value={slip.fromMonth} onChange={(event) => setSlip({ ...slip, fromMonth: event.target.value, toMonth: slip.toMonth < event.target.value ? event.target.value : slip.toMonth })}>
            {months.map((month) => (
              <option key={month} value={month}>
                {monthLabel(month)}
              </option>
            ))}
          </select>
        </label>
        <label className="field tax-field">
          <span>To</span>
          <select aria-label="Last month" value={slip.toMonth} onChange={(event) => setSlip({ ...slip, toMonth: event.target.value })}>
            {months.map((month) => (
              <option key={month} value={month} disabled={month < slip.fromMonth}>
                {monthLabel(month)}
              </option>
            ))}
          </select>
          <small className="mute">
            {coveredMonths} {coveredMonths === 1 ? "month" : "months"} at these figures
          </small>
        </label>
      </div>

      <div className="slip-read">
        <label className="btn sm">
          Fill from a slip PDF
          <input
            type="file"
            accept="application/pdf"
            className="sr-only"
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = "";
              if (file) void readFile(file);
            }}
          />
        </label>
        <span className="small mute">Read on this device; the PDF isn&apos;t uploaded or kept, only the figures you save.</span>
      </div>
      {readState.step === "reading" && <p className="small mute">Reading the slip…</p>}
      {readState.step === "done" && (
        <p className="small">
          Read {readState.found} of {SLIP_FIELDS.length} figures from {readState.fileName}
          {readState.month ? ` (the slip for ${monthLabel(readState.month)})` : ""}. Check them below; anything missing stays 0.
        </p>
      )}
      {readState.step === "failed" && <p className="small warn">{readState.message}</p>}
      {readState.step === "password" && (
        <div className="slip-read">
          <label className="field tax-field">
            <span>{readState.incorrect ? "That password didn't work. Try again" : "This slip has a password"}</span>
            <input type="password" autoComplete="off" value={password} onChange={(event) => setPassword(event.target.value)} />
            <small className="mute">Often your PAN or date of birth; used only to open the file here.</small>
          </label>
          <button type="button" className="btn sm" disabled={!password} onClick={() => void readFile(readState.file, password)}>
            Open
          </button>
        </div>
      )}

      <p className="small mute tax-form-group">Each month, as on the slip</p>
      <div className="tax-form">
        {SLIP_FIELDS.map(({ key, label }) => (
          <MoneyField key={key} label={`${label} ₹`} value={slip[key]} onChange={(amount) => setFigure(key, amount)} />
        ))}
      </div>

      {showProblem && problem && <p className="small warn">{problem}</p>}
      <div className="row" style={{ gap: 8, marginTop: 12 }}>
        <button type="submit" className="btn sm primary">
          Save slip
        </button>
        <button type="button" className="btn sm ghost" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </form>
  );
}
