"use client";

import { useRef, useState } from "react";
import { fmtDate, inrFull } from "@/lib/format";
import { parseCsv } from "@/lib/insights";
import { detectSalary, parseStatement, type Account, type BudgetTransaction, type CategoryRule } from "@/lib/budget";
import { readXlsx } from "@/lib/xlsx";
import { budgetRequest } from "@/lib/budgetClient";

/** Reads a statement file on this device: CSV as text, .xlsx through the built-in reader. */
async function readRows(upload: File): Promise<string[][]> {
  const name = upload.name.toLowerCase();
  if (name.endsWith(".xlsx")) return readXlsx(await upload.arrayBuffer());
  if (name.endsWith(".xls")) throw new Error("Old Excel (.xls) files can't be read here. Open it and save as .xlsx or CSV, then import that.");
  if (name.endsWith(".pdf")) throw new Error("PDF statements aren't supported yet. Download the statement as CSV or Excel from your bank's website.");
  return parseCsv((await upload.text()).replace(/^﻿/, ""));
}

/**
 * Import a bank statement or card bill (CSV or Excel .xlsx). The file is read
 * in the browser; a preview shows what was found before anything is saved.
 * Lines already imported are skipped by the server.
 */
export function StatementImport({ rules, onImported }: { rules: CategoryRule[]; onImported: (latestMonth: string) => void }) {
  const [account, setAccount] = useState<Account>("bank");
  const [preview, setPreview] = useState<{ fileName: string; transactions: BudgetTransaction[]; skipped: number } | null>(null);
  const [message, setMessage] = useState<{ text: string; bad?: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);

  const onFile = async (upload: File | undefined) => {
    if (!upload) return;
    if (fileInput.current) fileInput.current.value = "";
    setPreview(null);
    if (upload.size > 5_000_000) return setMessage({ text: "That file is over 5 MB. Export a shorter date range.", bad: true });
    try {
      const parsed = parseStatement(await readRows(upload), account, rules);
      if (parsed.error) return setMessage({ text: `${parsed.error} Export the statement with a date, a description and amount (or withdrawal and deposit) columns.`, bad: true });
      if (!parsed.transactions.length) return setMessage({ text: "No transactions found in that file.", bad: true });
      setMessage(null);
      setPreview({ fileName: upload.name, transactions: parsed.transactions, skipped: parsed.skipped });
    } catch (error) {
      setMessage({ text: error instanceof Error ? error.message : "Couldn't read that file.", bad: true });
    }
  };

  const save = async () => {
    if (!preview) return;
    setBusy(true);
    const outcome = await budgetRequest("/api/budget/transactions", "POST", { transactions: preview.transactions });
    setBusy(false);
    if (!outcome.ok) return setMessage({ text: outcome.error ?? "Couldn't import.", bad: true });
    const { imported, duplicates } = outcome.data as { imported: number; duplicates: number };
    setMessage({ text: `Imported ${imported} new ${imported === 1 ? "line" : "lines"}${duplicates ? `; ${duplicates} were already saved` : ""}.` });
    const latest = preview.transactions.reduce((newest, transaction) => (transaction.date > newest ? transaction.date : newest), "");
    setPreview(null);
    onImported(latest.slice(0, 7));
  };

  const dates = preview?.transactions.map((transaction) => transaction.date).sort() ?? [];
  const moneyOut = preview?.transactions.filter((transaction) => transaction.direction === "out").reduce((total, transaction) => total + transaction.amount, 0) ?? 0;
  const moneyIn = preview?.transactions.filter((transaction) => transaction.direction === "in").reduce((total, transaction) => total + transaction.amount, 0) ?? 0;
  const salaryLine = preview && account === "bank" ? [...new Set(dates.map((date) => date.slice(0, 7)))].map((month) => detectSalary(preview.transactions, month)).find(Boolean) : null;

  return (
    <section className="panel" aria-labelledby="budget-import-h">
      <div className="panel-head">
        <h2 id="budget-import-h">Import a statement</h2>
        <span className="small mute">CSV or Excel (.xlsx), read on this device</span>
      </div>
      <div className="row" style={{ gap: 12, alignItems: "center" }}>
        <div className="seg" role="group" aria-label="Statement type">
          {(
            [
              ["bank", "Bank statement"],
              ["card", "Credit card bill"],
            ] as [Account, string][]
          ).map(([value, label]) => (
            <button key={value} type="button" aria-pressed={account === value} onClick={() => setAccount(value)}>
              {label}
            </button>
          ))}
        </div>
        <label className="btn primary" style={{ cursor: "pointer" }}>
          Choose file
          <input ref={fileInput} type="file" accept=".csv,.xlsx,.xls,.pdf,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" hidden onChange={(event) => void onFile(event.target.files?.[0])} />
        </label>
      </div>

      {preview && (
        <div className="budget-edit budget-preview" role="region" aria-label="Import preview">
          <p style={{ margin: 0 }}>
            <b>{preview.fileName}</b>: {preview.transactions.length} lines from {fmtDate(dates[0])} to {fmtDate(dates[dates.length - 1])} · {inrFull(moneyOut)} out · {inrFull(moneyIn)} in
            {preview.skipped ? ` · ${preview.skipped} lines skipped (no date or amount)` : ""}
          </p>
          {salaryLine && (
            <p className="small" style={{ margin: 0 }}>
              Salary found: <b>{inrFull(salaryLine.amount)}</b> on {fmtDate(salaryLine.date, false)} from {salaryLine.merchant}.
            </p>
          )}
          <div className="scroll">
            <table className="cards-sm">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Line</th>
                  <th className="num">Amount</th>
                </tr>
              </thead>
              <tbody>
                {preview.transactions.slice(0, 6).map((transaction) => (
                  <tr key={transaction.key}>
                    <td data-hide-sm>{fmtDate(transaction.date, false)}</td>
                    <td>
                      {transaction.merchant}
                      <span className="cell-sub">{transaction.category}</span>
                    </td>
                    <td className="num">{transaction.direction === "in" ? `+${inrFull(transaction.amount)}` : inrFull(transaction.amount)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {preview.transactions.length > 6 && <p className="small mute" style={{ margin: 0 }}>and {preview.transactions.length - 6} more.</p>}
          <div className="row-actions">
            <button type="button" className="btn primary sm" disabled={busy} onClick={() => void save()}>
              Import {preview.transactions.length} lines
            </button>
            <button type="button" className="btn ghost sm" onClick={() => setPreview(null)}>
              Cancel
            </button>
          </div>
        </div>
      )}
      {message && (
        <p className={`notice ${message.bad ? "bad" : "ok"}`} role="status" style={{ marginTop: 12 }}>
          {message.text}
        </p>
      )}
      <p className="small mute" style={{ maxWidth: "80ch", marginTop: 12 }}>
        Download the statement from your bank or card website as CSV or Excel. The file is read on this device; only the lines (date, description, amount, balance) are saved to your database. Importing the same statement again adds nothing. PDF statements and automatic import (statement emails, Account Aggregator, phone) are planned.
      </p>
    </section>
  );
}
