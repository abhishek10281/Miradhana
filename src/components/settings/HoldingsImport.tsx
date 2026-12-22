"use client";

import { useState } from "react";
import { HOLDINGS_CSV_TEMPLATE } from "@/lib/holdingsCsv";
import { usePortfolioStore } from "@/lib/portfolio";

/**
 * Settings → Your holdings (manual data source): paste or upload a holdings
 * CSV and save it as a snapshot. The file replaces the manual holdings only
 * (broker `manual`); connected brokers' holdings stay. The file is read in
 * the browser and sent as text; the server checks every row again.
 */
export function HoldingsImport() {
  const [csv, setCsv] = useState("");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<{ ok?: string; error?: string; problems?: string[] } | null>(null);
  const reload = usePortfolioStore((state) => state.load);

  const readFile = async (file: File | undefined) => {
    if (file) setCsv(await file.text());
  };
  const save = async () => {
    setBusy(true);
    setStatus(null);
    try {
      const response = await fetch("/api/portfolio/import", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ csv }) });
      const answer = (await response.json().catch(() => ({}))) as { saved?: boolean; funds?: number; stocks?: number; error?: string; problems?: string[] };
      if (!response.ok) setStatus({ error: answer.error ?? "Couldn't import.", problems: answer.problems });
      else {
        setStatus({ ok: answer.saved ? `Saved ${answer.funds} funds and ${answer.stocks} stocks.` : "Nothing changed since your last snapshot.", problems: answer.problems });
        await reload();
      }
    } catch {
      setStatus({ error: "Couldn't reach Miradhana. Try again." });
    }
    setBusy(false);
  };
  const template = `data:text/csv;charset=utf-8,${encodeURIComponent(HOLDINGS_CSV_TEMPLATE)}`;

  return (
    <section className="panel settings-block" id="holdings-import" aria-labelledby="holdings-h">
      <div className="panel-head">
        <h2 id="holdings-h">Your holdings</h2>
        <a className="small" href={template} download="miradhana-holdings.csv">
          Download the template
        </a>
      </div>
      <p className="small mute" style={{ marginTop: 0 }}>
        One row per fund or stock: <code>type, name, id, category, units, invested, current, sip</code>. The file is all your manual holdings, so a holding left out counts as sold; holdings from connected brokers (Brokers, above) stay as they are and show a Manual pill next to theirs. Tradebooks for SIP history and stock lots are imported in History and Stocks.
      </p>
      <label className="field">
        <span>CSV</span>
        <textarea rows={6} value={csv} onChange={(event) => setCsv(event.target.value)} placeholder={HOLDINGS_CSV_TEMPLATE} spellCheck={false} />
      </label>
      <div className="row" style={{ marginTop: 8 }}>
        <label className="btn">
          Choose a file
          <input type="file" accept=".csv,text/csv" hidden onChange={(event) => readFile(event.target.files?.[0])} />
        </label>
        <button className="btn primary" type="button" disabled={busy || !csv.trim()} onClick={save}>
          {busy ? "Saving…" : "Save holdings"}
        </button>
      </div>
      {status?.ok && <p className="notice ok" role="status">{status.ok}</p>}
      {status?.error && <p className="field-error" role="alert">{status.error}</p>}
      {status?.problems?.length ? (
        <ul className="small mute">
          {status.problems.slice(0, 10).map((problem) => (
            <li key={problem}>{problem}</li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}
