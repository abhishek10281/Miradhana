"use client";

import { useState } from "react";
import { brokerDefinition, type BrokerId } from "@/lib/brokers";
import { holdingsTable } from "@/lib/holdingsCsv";
import { readSpreadsheetRows } from "@/lib/spreadsheetRows";

/** Where to find the file, for the brokers whose steps are known. */
const DOWNLOAD_STEPS: Partial<Record<BrokerId, string>> = {
  groww: "On Groww, open your profile, then Reports, and download the stocks holdings statement. Funds held at Groww come in with a CAS statement instead.",
  angelone: "Download your holdings from Angel One (Portfolio → Holdings → Download).",
};

/** The holdings table inside a broker's Excel or CSV file, or what's wrong with the file. */
async function tableIn(file: File): Promise<{ csv: string } | { error: string }> {
  try {
    const csv = holdingsTable(await readSpreadsheetRows(file));
    return csv ? { csv } : { error: "No holdings table in that file. It needs a stock name or ISIN column and a quantity column." };
  } catch (error) {
    return { error: error instanceof Error ? error.message : "Couldn't read that file. Download it again, or save it as .xlsx or CSV." };
  }
}

/**
 * Settings → Brokers → upload: the holdings file a broker lets you download
 * (Groww, Angel One), Excel or CSV. It is read in the browser, and only its
 * holdings table is sent to `POST /api/brokers/upload`, without the lines
 * around it that name the person. It replaces that broker's holdings only.
 * Calls `onSaved` after a successful upload so the list and portfolio reload.
 */
export function BrokerUpload({ broker, onSaved, onCancel }: { broker: BrokerId; onSaved: () => Promise<void> | void; onCancel: () => void }) {
  const label = brokerDefinition(broker).label;
  const [csv, setCsv] = useState("");
  const [fileName, setFileName] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<{ ok?: string; error?: string; problems?: string[] } | null>(null);

  const readFile = async (file: File | undefined) => {
    if (!file) return;
    setFileName(file.name);
    setStatus(null);
    const read = await tableIn(file);
    setCsv("csv" in read ? read.csv : "");
    if ("error" in read) setStatus({ error: read.error });
  };
  const upload = async () => {
    setBusy(true);
    setStatus(null);
    try {
      const response = await fetch("/api/brokers/upload", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ broker, csv }) });
      const answer = (await response.json().catch(() => ({}))) as { saved?: boolean; stocks?: number; error?: string; problems?: string[] };
      if (!response.ok) setStatus({ error: answer.error ?? "Couldn't read that file.", problems: answer.problems });
      else {
        setStatus({ ok: answer.saved ? `Saved ${answer.stocks} ${answer.stocks === 1 ? "holding" : "holdings"} from ${label}.` : `Nothing changed since your last ${label} upload.`, problems: answer.problems });
        await onSaved();
      }
    } catch {
      setStatus({ error: "Couldn't reach Miradhana. Try again." });
    }
    setBusy(false);
  };

  return (
    <div className="broker-upload" role="group" aria-label={`Upload holdings from ${label}`}>
      <p className="small" style={{ margin: 0 }}>
        <b>Upload holdings from {label}.</b> <span className="mute">{DOWNLOAD_STEPS[broker]} Then choose the file. It is read here, and only the holdings are saved, not your name or client code. It replaces your {label} holdings; other brokers stay.</span>
      </p>
      <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
        <label className="btn">
          {fileName ? "Choose another file" : "Choose a file"}
          <input type="file" accept=".xlsx,.csv,text/csv" hidden onChange={(event) => readFile(event.target.files?.[0])} />
        </label>
        <button className="btn primary" type="button" disabled={busy || !csv.trim()} onClick={upload}>
          {busy ? "Saving…" : "Save holdings"}
        </button>
        <button className="btn ghost" type="button" onClick={onCancel}>
          Close
        </button>
      </div>
      {fileName && <p className="small mute" style={{ margin: 0 }}>{fileName}</p>}
      {status?.ok && <p className="notice ok" role="status">{status.ok}</p>}
      {status?.error && <p className="field-error" role="alert">{status.error}</p>}
      {status?.problems?.length ? (
        <ul className="small mute" style={{ margin: 0 }}>
          {status.problems.slice(0, 10).map((problem) => (
            <li key={problem}>{problem}</li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
