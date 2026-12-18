"use client";

import { useState } from "react";
import { useSettings } from "@/lib/store";
import { inrCompact, newId } from "@/lib/format";
import { durationLabel, type SavedPlan } from "@/lib/sipPlan";
import { useUndoable } from "@/lib/undo";

/** What a saved plan comes to, worked out with today's Kite figures by the planner. */
export interface PlanOutcome {
  monthlySip: number;
  /** months until worth reaches the target, null if not within 50 years */
  worthMonths: number | null;
  /** months until that much is put in, null if not within 50 years */
  putInMonths: number | null;
  /** worth in 20 years */
  worthIn20: number;
}

const savedLabel = (iso: string) => new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
const returnText = (saved: SavedPlan) => (saved.singleReturn == null ? `by type (equity ${saved.returns.Equity}%)` : `${saved.singleReturn}%`);
const reachText = (months: number | null) => (months == null ? "not within 50 yrs" : months === 0 ? "already there" : durationLabel(months));

/**
 * Plan → Saved plans: save the current plan under a name, open,
 * duplicate or delete a saved one, and compare two side by side (inputs and
 * what each comes to today). Saved with the other settings, so they follow
 * you across devices.
 */
export function SavedPlans({ current, outcomeOf, onOpen }: { current: Omit<SavedPlan, "id" | "name" | "savedAt">; outcomeOf: (saved: Pick<SavedPlan, "plan" | "monthlySip" | "singleReturn" | "returns">) => PlanOutcome; onOpen: (saved: SavedPlan) => void }) {
  const savedPlans = useSettings((state) => state.savedPlans);
  const savePlan = useSettings((state) => state.savePlan);
  const deleteSavedPlan = useSettings((state) => state.deleteSavedPlan);
  const undoable = useUndoable();
  const [name, setName] = useState("");
  const [compare, setCompare] = useState<string[]>([]);
  const compared = compare.map((id) => savedPlans.find((saved) => saved.id === id)).filter((saved): saved is SavedPlan => !!saved);

  const save = () => {
    const trimmed = name.trim() || `Plan ${savedPlans.length + 1}`;
    savePlan({ ...current, id: newId(), name: trimmed.slice(0, 80), savedAt: new Date().toISOString() });
    setName("");
  };
  const toggleCompare = (id: string) => setCompare((previous) => (previous.includes(id) ? previous.filter((other) => other !== id) : [...previous, id].slice(-2)));

  return (
    <section className="panel section" aria-labelledby="saved-plans-h">
      <div className="panel-head">
        <h2 id="saved-plans-h">Saved plans</h2>
        <span className="small mute">{savedPlans.length ? `${savedPlans.length} saved` : "none yet"}</span>
      </div>
      <form
        className="row"
        style={{ gap: 8, alignItems: "end" }}
        onSubmit={(event) => {
          event.preventDefault();
          save();
        }}
      >
        <label className="field" style={{ flex: "1 1 220px", maxWidth: 320 }}>
          <span>Name</span>
          <input value={name} maxLength={80} placeholder={`Plan ${savedPlans.length + 1}`} onChange={(event) => setName(event.target.value)} />
        </label>
        <button type="submit" className="btn">
          Save this plan
        </button>
      </form>

      {savedPlans.length > 0 && (
        <ul className="saved-plans">
          {savedPlans.map((saved) => {
            const outcome = outcomeOf(saved);
            return (
              <li key={saved.id}>
                <label className="row small" style={{ gap: 8, alignItems: "center", minWidth: 0, flex: "1 1 240px" }}>
                  <input type="checkbox" style={{ width: "auto", minHeight: 0 }} checked={compare.includes(saved.id)} onChange={() => toggleCompare(saved.id)} aria-label={`Compare ${saved.name}`} />
                  <span style={{ minWidth: 0 }}>
                    <strong>{saved.name}</strong>
                    <span className="mute">
                      {" "}
                      · {inrCompact(saved.plan.target)} · {inrCompact(outcome.monthlySip)}/mo · {returnText(saved)} · saved {savedLabel(saved.savedAt)}
                    </span>
                  </span>
                </label>
                <div className="row" style={{ gap: 4 }}>
                  <button type="button" className="btn ghost sm" onClick={() => onOpen(saved)}>
                    Open
                  </button>
                  <button type="button" className="btn ghost sm" onClick={() => savePlan({ ...saved, id: newId(), name: `${saved.name} (copy)`.slice(0, 80), savedAt: new Date().toISOString() })}>
                    Duplicate
                  </button>
                  <button type="button" className="btn ghost sm" onClick={() => undoable(`"${saved.name}" deleted`, () => deleteSavedPlan(saved.id))}>
                    Delete
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {compared.length === 2 ? (
        <div className="scroll" style={{ marginTop: 16 }}>
          <table className="wide">
            <caption className="sr-only">Two saved plans compared</caption>
            <thead>
              <tr>
                <th scope="col"> </th>
                {compared.map((saved) => (
                  <th scope="col" key={saved.id} className="num">
                    {saved.name}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {(
                [
                  ["Target", (saved: SavedPlan) => inrCompact(saved.plan.target)],
                  ["Monthly SIP", (saved: SavedPlan) => `${inrCompact(outcomeOf(saved).monthlySip)}${saved.monthlySip == null ? " (Kite)" : ""}`],
                  ["Step-up a year", (saved: SavedPlan) => `${saved.plan.stepUp}%`],
                  ["Return", returnText],
                  ["Worth reaches target", (saved: SavedPlan) => reachText(outcomeOf(saved).worthMonths)],
                  ["Put in reaches target", (saved: SavedPlan) => reachText(outcomeOf(saved).putInMonths)],
                  ["Worth in 20 years", (saved: SavedPlan) => inrCompact(outcomeOf(saved).worthIn20)],
                ] as const
              ).map(([label, valueOf]) => (
                <tr key={label}>
                  <th scope="row" style={{ fontWeight: 400 }}>
                    {label}
                  </th>
                  {compared.map((saved) => (
                    <td key={saved.id} className="num">
                      {valueOf(saved)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        savedPlans.length > 1 && <p className="small mute" style={{ margin: "12px 0 0" }}>Tick two plans to compare them.</p>
      )}
    </section>
  );
}
