"use client";

import { useState } from "react";
import { todayISO } from "@/lib/format";
import { splitName } from "@/lib/fundInsights";
import { parsePastedTable, type TransactionKind } from "@/lib/mfWithdrawals";
import { sendJson } from "@/lib/useMfPlans";
import type { Fund } from "@/lib/types";

const KIND_LABEL: Record<TransactionKind, string> = { redemption: "Redemption (SWP)", switch_out: "Switch out (STP)", switch_in: "Switch in (STP)" };

/**
 * Two ways to record redemptions and switches by hand: a one-row form, and a
 * table pasted from Coin's order history (or a spreadsheet) with a header row.
 * Both go to POST /api/finance/plan-transactions, which saves only new rows.
 */
export function RecordTransactions({ funds, onSaved }: { funds: Fund[]; onSaved: () => void }) {
  const [mode, setMode] = useState<"closed" | "manual" | "paste">("closed");
  const [message, setMessage] = useState<{ text: string; bad: boolean } | null>(null);

  const send = async (source: "manual" | "paste", transactions: unknown[]) => {
    const result = await sendJson("/api/finance/plan-transactions", "POST", { source, transactions });
    if (result.error) {
      setMessage({ text: result.error, bad: true });
      return false;
    }
    const written = Number(result.written ?? 0);
    const skipped = Number(result.skipped ?? 0);
    setMessage({ text: `${written ? `Saved ${written} ${written === 1 ? "row" : "rows"}` : "Nothing new to save"}${result.unchanged ? `, ${result.unchanged} already recorded` : ""}${skipped ? `, ${skipped} skipped (purchases or orders that didn't go through)` : ""}.`, bad: false });
    onSaved();
    return true;
  };

  return (
    <div style={{ marginTop: 12 }}>
      <div className="row" style={{ gap: 8 }}>
        <button type="button" className="btn sm" aria-expanded={mode === "manual"} onClick={() => setMode(mode === "manual" ? "closed" : "manual")}>
          Add a transaction
        </button>
        <button type="button" className="btn sm" aria-expanded={mode === "paste"} onClick={() => setMode(mode === "paste" ? "closed" : "paste")}>
          Paste a table
        </button>
      </div>
      {message && (
        <p className={message.bad ? "field-error" : "small"} role="status">
          {message.text}
        </p>
      )}
      {mode === "manual" && <ManualRow funds={funds} onSend={(row) => send("manual", [row])} />}
      {mode === "paste" && <PasteTable onSend={(rows) => send("paste", rows)} />}
    </div>
  );
}

/** One redemption or switch leg typed in. */
function ManualRow({ funds, onSend }: { funds: Fund[]; onSend: (row: Record<string, unknown>) => Promise<boolean> }) {
  const [kind, setKind] = useState<TransactionKind>("redemption");
  const [fundId, setFundId] = useState(funds[0]?.id ?? "");
  const [date, setDate] = useState(todayISO());
  const [amount, setAmount] = useState("");
  const [units, setUnits] = useState("");
  const [nav, setNav] = useState("");
  const [orderId, setOrderId] = useState("");
  const [busy, setBusy] = useState(false);
  const fund = funds.find((candidate) => candidate.id === fundId);
  return (
    <form
      className="row"
      style={{ gap: 12, alignItems: "end", flexWrap: "wrap", marginTop: 12 }}
      aria-label="Add a transaction"
      onSubmit={async (event) => {
        event.preventDefault();
        setBusy(true);
        const saved = await onSend({ type: kind, date, fund: fund?.name ?? fundId, fund_id: fundId, amount: Number(amount), units: units ? Number(units) : null, nav: nav ? Number(nav) : null, ...(orderId.trim() ? { order_id: orderId.trim() } : {}) });
        setBusy(false);
        if (saved) {
          setAmount("");
          setUnits("");
          setNav("");
          setOrderId("");
        }
      }}
    >
      <label className="field" style={{ width: 170 }}>
        <span>Type</span>
        <select value={kind} onChange={(event) => setKind(event.target.value as TransactionKind)}>
          {Object.entries(KIND_LABEL).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
      </label>
      <label className="field" style={{ minWidth: 200, flex: 1 }}>
        <span>Fund</span>
        <select value={fundId} onChange={(event) => setFundId(event.target.value)} required>
          {funds.map((candidate) => (
            <option key={candidate.id} value={candidate.id}>
              {splitName(candidate.name).short}
            </option>
          ))}
        </select>
      </label>
      <label className="field" style={{ width: 150 }}>
        <span>Date</span>
        <input type="date" value={date} onChange={(event) => setDate(event.target.value)} required />
      </label>
      <label className="field" style={{ width: 120 }}>
        <span>Amount ₹</span>
        <input type="number" min={0} step="any" inputMode="decimal" value={amount} onChange={(event) => setAmount(event.target.value)} required />
      </label>
      <label className="field" style={{ width: 100 }}>
        <span>Units</span>
        <input type="number" min={0} step="any" inputMode="decimal" value={units} onChange={(event) => setUnits(event.target.value)} />
      </label>
      <label className="field" style={{ width: 100 }}>
        <span>NAV</span>
        <input type="number" min={0} step="any" inputMode="decimal" value={nav} onChange={(event) => setNav(event.target.value)} />
      </label>
      <label className="field" style={{ width: 140 }}>
        <span>Order id (optional)</span>
        <input type="text" value={orderId} onChange={(event) => setOrderId(event.target.value)} maxLength={64} />
      </label>
      <button type="submit" className="btn primary" disabled={busy || !fundId || !(Number(amount) >= 0) || amount === ""}>
        {busy ? "Saving…" : "Save"}
      </button>
    </form>
  );
}

/** A pasted table, checked in the browser first so problems show before anything is sent. */
function PasteTable({ onSend }: { onSend: (rows: unknown[]) => Promise<boolean> }) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const preview = text.trim() ? parsePastedTable(text) : null;
  return (
    <div style={{ display: "grid", gap: 8, marginTop: 12 }}>
      <label className="field">
        <span>Copy the rows from Coin → Mutual funds → Orders (with the header row) and paste them here</span>
        <textarea rows={6} value={text} onChange={(event) => setText(event.target.value)} placeholder={"Date\tFund\tType\tAmount\tUnits\tNAV\tOrder ID\tStatus"} style={{ fontFamily: "ui-monospace, monospace", fontSize: 13 }} />
      </label>
      {preview && (
        <p className="small" role="status">
          {preview.transactions.length} redemptions or switches found{preview.skipped ? `, ${preview.skipped} other rows skipped` : ""}.
          {preview.errors.slice(0, 5).map((error) => (
            <span key={error} className="field-error" style={{ display: "block" }}>
              {error}
            </span>
          ))}
        </p>
      )}
      <div>
        <button
          type="button"
          className="btn primary"
          disabled={busy || !preview || !preview.transactions.length || preview.errors.length > 0}
          onClick={async () => {
            if (!preview) return;
            setBusy(true);
            const saved = await onSend(preview.transactions.map((transaction) => ({ ...transaction, type: transaction.kind, date: transaction.traded_on })));
            setBusy(false);
            if (saved) setText("");
          }}
        >
          {busy ? "Saving…" : "Save these rows"}
        </button>
      </div>
    </div>
  );
}
