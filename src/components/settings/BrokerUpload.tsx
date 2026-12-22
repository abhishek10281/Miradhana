"use client";

import { useState } from "react";
import { brokerDefinition, type BrokerId } from "@/lib/brokers";

/**
 * Settings → Brokers → upload: the holdings CSV a broker lets you download
 * (Angel One), read in the browser and sent as text to
 * `POST /api/brokers/upload`. It replaces that broker's holdings only.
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
    setCsv(await file.text());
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
        <b>Upload holdings from {label}.</b> <span className="mute">Download your holdings as CSV from {label} (Portfolio → Holdings → Download), then choose the file. It replaces your {label} holdings; other brokers stay.</span>
      </p>
      <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
        <label className="btn">
          {fileName ? "Choose another file" : "Choose a file"}
          <input type="file" accept=".csv,text/csv" hidden onChange={(event) => readFile(event.target.files?.[0])} />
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
