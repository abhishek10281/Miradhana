"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { brokerNames } from "@/lib/brokers";
import { casRemainder, parseCasLines, type CasFund, type CasRow } from "@/lib/cas";
import { inrFull } from "@/lib/format";
import { usePortfolio, usePortfolioStore } from "@/lib/portfolio";
import { PdfPasswordNeeded, readPdfLines } from "@/lib/readPdfText";

/** The fund rows read from a statement, its value date and what couldn't be read: all that's kept once the PDF is read. */
interface ReadStatement {
  funds: CasFund[];
  asOf: string | null;
  problems: string[];
}

/** "Adds", "Already at Zerodha", or how much of a partly counted row is added. */
function countedWords(row: CasRow): string {
  if (!row.alreadyAt.length) return "Adds";
  if (row.adds.units <= 0) return `Already at ${brokerNames(row.alreadyAt)}`;
  return `Adds ${row.adds.units.toFixed(3)} of ${row.fund.units.toFixed(3)} units; rest at ${brokerNames(row.alreadyAt)}`;
}

/** "2026-12-18" → "18 Dec 2026". */
function dayWords(iso: string): string {
  return new Date(`${iso}T00:00:00`).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
}

/**
 * Settings → Brokers → CAS statement: reads a consolidated account statement
 * PDF from CAMS or KFintech **in the browser** (pdf.js), asks for its password
 * when it has one, and previews the funds found: what each adds and which
 * connected broker already counts it. Only the six fund fields of
 * {@link CasFund} are kept and sent to `POST /api/brokers/upload`; the PDF,
 * its password, and the PAN, name, contact details and transactions on it
 * never leave the device. On the public demo (`demo`) reading works and
 * saving is off. Calls `onSaved` after a save so the list reloads.
 */
export function CasUpload({ demo, onSaved, onCancel }: { demo: boolean; onSaved: () => Promise<void> | void; onCancel: () => void }) {
  const portfolio = usePortfolio();
  const fileRef = useRef<File | null>(null);
  const [fileName, setFileName] = useState<string | null>(null);
  const [needsPassword, setNeedsPassword] = useState(false);
  const [password, setPassword] = useState("");
  const [reading, setReading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [statement, setStatement] = useState<ReadStatement | null>(null);
  const [status, setStatus] = useState<{ ok?: string; error?: string } | null>(null);

  useEffect(() => {
    if (usePortfolioStore.getState().status === "idle") void usePortfolioStore.getState().load({ quiet: true });
  }, []);

  // The demo's made-up funds go when this is saved, so nothing counts as already held there.
  const remainder = useMemo(() => (statement ? casRemainder(statement.funds, portfolio.madeUp ? [] : portfolio.funds) : null), [statement, portfolio.madeUp, portfolio.funds]);
  const added = remainder?.rows.reduce((sum, row) => sum + row.adds.current, 0) ?? 0;
  const alreadyCounted = remainder?.rows.filter((row) => row.alreadyAt.length).length ?? 0;

  const read = async (passwordToTry?: string) => {
    const file = fileRef.current;
    if (!file) return;
    setReading(true);
    setStatus(null);
    try {
      const lines = await readPdfLines(file, passwordToTry);
      const parsed = parseCasLines(lines);
      // Keep only the fund rows; the lines (PAN, name, address, transactions) go out of scope here.
      setStatement({ funds: parsed.funds, asOf: parsed.asOf, problems: parsed.problems });
      setNeedsPassword(false);
      fileRef.current = null;
      if (!parsed.funds.length) setStatus({ error: parsed.problems[0] ?? "No funds found in the statement." });
    } catch (error) {
      if (error instanceof PdfPasswordNeeded) {
        setNeedsPassword(true);
        if (error.incorrect) setStatus({ error: error.message });
      } else {
        setStatus({ error: "Couldn't read that PDF. Download the statement again from CAMS or KFintech." });
      }
    } finally {
      setPassword("");
      setReading(false);
    }
  };

  const choose = (file: File | undefined) => {
    if (!file) return;
    fileRef.current = file;
    setFileName(file.name);
    setStatement(null);
    setNeedsPassword(false);
    void read();
  };

  const save = async () => {
    if (!statement?.funds.length) return;
    setSaving(true);
    setStatus(null);
    try {
      const response = await fetch("/api/brokers/upload", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ broker: "cas", funds: statement.funds }) });
      const answer = (await response.json().catch(() => ({}))) as { saved?: boolean; funds?: number; error?: string };
      if (!response.ok) setStatus({ error: answer.error ?? "Couldn't save the funds." });
      else {
        setStatus({ ok: answer.saved ? `Saved ${answer.funds} ${answer.funds === 1 ? "fund" : "funds"} from your statement.` : "Nothing changed since your last statement." });
        await onSaved();
      }
    } catch {
      setStatus({ error: "Couldn't reach Miradhana. Try again." });
    }
    setSaving(false);
  };

  return (
    <div className="broker-upload" role="group" aria-label="Read a CAS statement">
      <p className="small" style={{ margin: 0 }}>
        <b>Read a CAS statement.</b>{" "}
        <span className="mute">
          Ask CAMS or KFintech for a detailed consolidated account statement (PDF). Miradhana reads it in this browser: the PDF and its password never leave your device.
        </span>
      </p>
      <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
        <label className="btn">
          {fileName ? "Choose another statement" : "Choose the PDF"}
          <input type="file" accept="application/pdf,.pdf" hidden onChange={(event) => choose(event.target.files?.[0])} />
        </label>
        <button className="btn ghost" type="button" onClick={onCancel}>
          Close
        </button>
      </div>
      {fileName && <p className="small mute" style={{ margin: 0 }}>{fileName}</p>}

      {needsPassword && (
        <form
          className="row"
          style={{ gap: 8, flexWrap: "wrap", alignItems: "end" }}
          onSubmit={(event) => {
            event.preventDefault();
            void read(password);
          }}
        >
          <label className="field">
            <span>PDF password</span>
            <input type="password" name="cas-pdf-secret" autoComplete="off" data-1p-ignore data-lpignore="true" spellCheck={false} value={password} onChange={(event) => setPassword(event.target.value)} />
          </label>
          <button className="btn primary" type="submit" disabled={reading || !password}>
            {reading ? "Opening…" : "Open"}
          </button>
          <p className="small mute" style={{ margin: 0, flexBasis: "100%" }}>
            The password you set when you asked for the statement. It&apos;s used once, here, and not kept.
          </p>
        </form>
      )}
      {reading && !needsPassword && <p className="small mute" style={{ margin: 0 }}>Reading…</p>}

      {statement && remainder && statement.funds.length > 0 && (
        <div className="cas-preview">
          <table>
            <thead>
              <tr>
                <th>Fund</th>
                <th className="num">Value</th>
                <th>Counted</th>
              </tr>
            </thead>
            <tbody>
              {remainder.rows.map((row) => (
                <tr key={`${row.fund.isin}-${row.fund.folio}`} className={row.adds.units > 0 ? undefined : "mute"}>
                  <td>
                    <span className="cas-fund">{row.fund.name}</span>
                    <span className="small mute">
                      Folio {row.fund.folio || "—"} · {row.fund.units.toFixed(3)} units
                    </span>
                  </td>
                  <td className="num">{inrFull(row.fund.current)}</td>
                  <td className="small">{countedWords(row)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="cas-totals small">
            {remainder.rows.length} {remainder.rows.length === 1 ? "fund" : "funds"} · {inrFull(added)} added from the statement
            {alreadyCounted ? ` · ${alreadyCounted} already counted at your brokers` : ""}
            {statement.asOf ? ` · values on ${dayWords(statement.asOf)}` : ""}
          </p>
          <p className="small mute" style={{ margin: 0 }}>
            Only fund name, ISIN, folio, units, cost and value are sent. Your PAN, name, contact details and transactions stay on this device.
          </p>
          {statement.problems.length > 0 && (
            <ul className="small mute" style={{ margin: 0 }}>
              {statement.problems.slice(0, 10).map((problem) => (
                <li key={problem}>{problem}</li>
              ))}
            </ul>
          )}
          <div className="row-actions">
            <button className="btn primary" type="button" disabled={demo || saving} onClick={save}>
              {saving ? "Saving…" : "Save funds"}
            </button>
            {demo && <span className="small mute">Saving is off on the demo. Run your own copy to save.</span>}
          </div>
        </div>
      )}
      {status?.ok && (
        <p className="notice ok" role="status">
          {status.ok}
        </p>
      )}
      {status?.error && (
        <p className="field-error" role="alert">
          {status.error}
        </p>
      )}
    </div>
  );
}
