"use client";

import { useState } from "react";
import { useSettings } from "@/lib/store";
import { usePortfolio } from "@/lib/portfolio";
import { inr, inrFull, todayISO, newId } from "@/lib/format";
import { ASSET_KINDS, netWorth, type Asset, type AssetKind } from "@/lib/insights";
import { Stat } from "@/components/ui";
import { AllocationBar } from "@/components/viz";
import { useUndoable } from "@/lib/undo";

const KIND_COLOR: Record<AssetKind, string> = {
  EPF: "var(--c-2)",
  PPF: "var(--c-5)",
  NPS: "var(--c-1)",
  Bank: "var(--c-8)",
  FD: "var(--c-6)",
  Gold: "var(--d-gold)",
  Property: "var(--c-4)",
  Other: "var(--c-7)",
  Loan: "var(--warn)",
};

/** Net worth: Kite portfolio plus assets and loans entered by hand. */
export function NetWorth() {
  const portfolio = usePortfolio();
  const assets = useSettings((state) => state.assets);
  const upsert = useSettings((state) => state.upsertAsset);
  const remove = useSettings((state) => state.removeAsset);
  const undoable = useUndoable();
  const [kind, setKind] = useState<AssetKind>("EPF");
  const [label, setLabel] = useState("");
  const [value, setValue] = useState("");
  const worth = netWorth(portfolio.current, assets);
  const owned = assets.filter((asset) => asset.kind !== "Loan");
  const loans = assets.filter((asset) => asset.kind === "Loan");

  const add = (event: React.FormEvent) => {
    event.preventDefault();
    const amount = Number(value);
    if (!Number.isFinite(amount) || amount <= 0) return;
    upsert({ id: newId(), kind, label: label.trim() || kind, value: amount, updated: todayISO() });
    setLabel("");
    setValue("");
  };

  const parts = [
    { key: "kite", label: "Funds + stocks", value: portfolio.current, color: "var(--d-equity)" },
    ...ASSET_KINDS.filter((assetKind) => assetKind !== "Loan").map((assetType) => ({ key: assetType, label: assetType, value: owned.filter((asset) => asset.kind === assetType).reduce((total, asset) => total + asset.value, 0), color: KIND_COLOR[assetType] })),
  ].filter((part) => part.value > 0);

  return (
    <>
      <div className="figs tint tint-pale">
        <Stat label="Net worth" value={inrFull(worth.total)} sub="everything you own, minus loans" />
        <Stat label="Other assets" value={inrFull(worth.owned)} sub={`${owned.length} entered by hand`} />
        <Stat label="Loans" value={worth.owed ? `−${inrFull(worth.owed)}` : "₹0"} sub={`${loans.length} ${loans.length === 1 ? "loan" : "loans"}`} />
      </div>
      {parts.length > 1 && (
        <section className="panel section" aria-labelledby="nwmix-h">
          <div className="panel-head">
            <h2 id="nwmix-h">What it&apos;s made of</h2>
          </div>
          <AllocationBar label="Net worth by asset" parts={parts} />
        </section>
      )}
      <section className="panel section" aria-labelledby="nwadd-h">
        <div className="panel-head">
          <h2 id="nwadd-h">Assets and loans</h2>
          <span className="small mute">update the value whenever you check a statement</span>
        </div>
        <form className="row" style={{ gap: 12, alignItems: "end", marginBottom: 16 }} onSubmit={add}>
          <label className="field" style={{ width: 140 }}>
            <span>Type</span>
            <select value={kind} onChange={(event) => setKind(event.target.value as AssetKind)}>
              {ASSET_KINDS.map((assetKind) => (
                <option key={assetKind} value={assetKind}>
                  {assetKind === "Loan" ? "Loan (owed)" : assetKind}
                </option>
              ))}
            </select>
          </label>
          <label className="field" style={{ flex: "1 1 180px" }}>
            <span>Name</span>
            <input value={label} onChange={(event) => setLabel(event.target.value)} placeholder={kind === "Loan" ? "e.g. Car loan" : "e.g. EPF (employer)"} maxLength={60} />
          </label>
          <label className="field" style={{ width: 170 }}>
            <span>{kind === "Loan" ? "Outstanding ₹" : "Value ₹"}</span>
            <input type="number" min={1} step={1000} inputMode="numeric" value={value} onChange={(event) => setValue(event.target.value)} required />
          </label>
          <button className="btn primary" type="submit">
            Add
          </button>
        </form>
        {assets.length === 0 ? (
          <div className="empty">
            <strong>Nothing added yet</strong>Add EPF, PPF, NPS, bank balances, FDs, gold or property, and any loans, to see your full net worth.
          </div>
        ) : (
          <div className="scroll">
            <table className="cards-sm assets">
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Type</th>
                  <th className="num">Value ₹</th>
                  <th>Updated</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {[...owned, ...loans].map((asset) => (
                  <AssetRow key={asset.id} asset={asset} onSave={upsert} onRemove={() => undoable(`${asset.label} removed`, () => remove(asset.id))} />
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}

function AssetRow({ asset: savedAsset, onSave, onRemove }: { asset: Asset; onSave: (asset: Asset) => void; onRemove: () => void }) {
  const [draftValue, setDraftValue] = useState(String(savedAsset.value));
  const commit = () => {
    const amount = Number(draftValue);
    if (Number.isFinite(amount) && amount >= 0 && amount !== savedAsset.value) onSave({ ...savedAsset, value: amount, updated: todayISO() });
    else setDraftValue(String(savedAsset.value));
  };
  return (
    <tr>
      <td>{savedAsset.label}</td>
      <td>
        <span className="badge">
          <i className="sw" style={{ background: KIND_COLOR[savedAsset.kind] }} />
          {savedAsset.kind}
        </span>
      </td>
      <td className="num">
        <input className="cell-input" aria-label={`${savedAsset.label} value`} type="number" min={0} inputMode="numeric" value={draftValue} onChange={(event) => setDraftValue(event.target.value)} onBlur={commit} onKeyDown={(event) => event.key === "Enter" && (event.target as HTMLInputElement).blur()} />
        <div className="small mute">{inr(savedAsset.value)}</div>
      </td>
      <td className="small mute" data-hide-sm>{new Date(savedAsset.updated).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}</td>
      <td>
        <button type="button" className="btn ghost sm" onClick={onRemove} aria-label={`Remove ${savedAsset.label}`}>
          Remove
        </button>
      </td>
    </tr>
  );
}
