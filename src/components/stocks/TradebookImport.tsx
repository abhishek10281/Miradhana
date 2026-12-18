"use client";

import { useRef, useState } from "react";
import { fmtDate } from "@/lib/format";
import { parseEquityTradebook } from "@/lib/stockTrades";

/** Stocks → import a Zerodha Console equity tradebook (CSV), parsed in the browser and saved per trade. */
export function TradebookImport({ coverage, onImported }: { coverage: { count: number; first: string | null; last: string | null } | null; onImported: () => void }) {
  const [message, setMessage] = useState<{ text: string; bad?: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);

  const onFile = async (upload?: File) => {
    if (!upload) return;
    if (fileInput.current) fileInput.current.value = "";
    if (upload.size > 10_000_000) return setMessage({ text: "That file is over 10 MB. Export one financial year at a time.", bad: true });
    const tradebook = parseEquityTradebook(await upload.text());
    if (tradebook.error) return setMessage({ text: tradebook.error, bad: true });
    if (!tradebook.trades.length) return setMessage({ text: "No equity (EQ) trades in that file. Choose Equity as the segment in Console.", bad: true });
    setBusy(true);
    const response = await fetch("/api/stocks/trades/import", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ trades: tradebook.trades }) }).catch(() => null);
    const result = response ? await response.json().catch(() => ({})) : {};
    setBusy(false);
    if (!response?.ok) return setMessage({ text: result.error ?? "Couldn't import. Try again.", bad: true });
    const parts = [`Imported ${result.imported} new trade${result.imported === 1 ? "" : "s"}`];
    if (result.alreadySaved) parts.push(`${result.alreadySaved} already saved, left as they were`);
    if (tradebook.skipped) parts.push(tradebook.skipped === 1 ? "skipped 1 line that wasn't an equity trade" : `skipped ${tradebook.skipped} lines that weren't equity trades`);
    setMessage({ text: `${parts.join("; ")}.` });
    onImported();
  };

  return (
    <>
      <div className="sipfy-import">
        <div>
          <b>Import your equity tradebook</b>
          <p className="small mute" style={{ margin: "2px 0 0", maxWidth: "70ch" }}>
            In Zerodha Console, open Reports → Tradebook, choose Equity and a date range (one financial year at a time), and download the CSV. Start from your first purchase so every lot is known. The file is read in your browser; only the trades are saved, and importing the same file twice adds nothing.
            {coverage?.count ? ` Saved so far: ${coverage.count} trades, ${fmtDate(coverage.first!)} to ${fmtDate(coverage.last!)}.` : ""}
          </p>
        </div>
        <label className="btn" style={{ cursor: busy ? "wait" : "pointer" }} aria-disabled={busy}>
          {busy ? "Importing…" : "Import tradebook CSV"}
          <input ref={fileInput} type="file" accept=".csv,text/csv" hidden disabled={busy} onChange={(event) => onFile(event.target.files?.[0])} />
        </label>
      </div>
      {message && (
        <p className={`notice ${message.bad ? "bad" : "ok"}`} role="status" style={{ marginTop: 12 }}>
          {message.text}
        </p>
      )}
    </>
  );
}
