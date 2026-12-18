"use client";

import { ALERT_LIMITS } from "@/lib/alerts";
import { useSettings } from "@/lib/store";

/** Keeps a typed threshold inside its limits; an empty or unreadable box keeps the current value. */
const within = (text: string, limits: { min: number; max: number }, current: number) => {
  const typed = Number(text);
  return text.trim() && Number.isFinite(typed) ? Math.min(limits.max, Math.max(limits.min, Math.round(typed))) : current;
};

/** Settings → Alerts: each rule on or off, its threshold, and bringing back dismissed alerts. Synced across devices. */
export function AlertSettings() {
  const rules = useSettings((state) => state.alertRules);
  const setRules = useSettings((state) => state.setAlertRules);
  const dismissedCount = useSettings((state) => Object.keys(state.alertDismissals).length);
  const clearDismissals = useSettings((state) => state.clearDismissals);
  return (
    <section className="panel settings-block" id="alerts" aria-labelledby="alerts-settings-h">
      <div className="panel-head">
        <h2 id="alerts-settings-h">Alerts</h2>
        <span className="small mute">Shown on Overview, with a count in the menu</span>
      </div>
      <div className="alert-rules">
        <div className="alert-rule">
          <label className="check">
            <input type="checkbox" checked={rules.fundDown.on} onChange={(event) => setRules({ fundDown: { ...rules.fundDown, on: event.target.checked } })} />
            <span>A fund is worth less than the money put in it by</span>
          </label>
          <label className="alert-threshold">
            <input
              aria-label="Percent down"
              type="number"
              inputMode="numeric"
              min={ALERT_LIMITS.fundDownPercent.min}
              max={ALERT_LIMITS.fundDownPercent.max}
              value={rules.fundDown.percent}
              disabled={!rules.fundDown.on}
              onChange={(event) => setRules({ fundDown: { ...rules.fundDown, percent: within(event.target.value, ALERT_LIMITS.fundDownPercent, rules.fundDown.percent) } })}
            />
            <span aria-hidden>%</span>
          </label>
        </div>
        <div className="alert-rule">
          <label className="check">
            <input type="checkbox" checked={rules.drift.on} onChange={(event) => setRules({ drift: { ...rules.drift, on: event.target.checked } })} />
            <span>A fund type drifts from your target split (Insights) by</span>
          </label>
          <label className="alert-threshold">
            <input
              aria-label="Points off target"
              type="number"
              inputMode="numeric"
              min={ALERT_LIMITS.driftBand.min}
              max={ALERT_LIMITS.driftBand.max}
              value={rules.drift.band}
              disabled={!rules.drift.on}
              onChange={(event) => setRules({ drift: { ...rules.drift, band: within(event.target.value, ALERT_LIMITS.driftBand, rules.drift.band) } })}
            />
            <span aria-hidden>points</span>
          </label>
        </div>
        <div className="alert-rule">
          <label className="check">
            <input type="checkbox" checked={rules.missedSip.on} onChange={(event) => setRules({ missedSip: { on: event.target.checked } })} />
            <span>A running SIP has no instalment for over 35 days</span>
          </label>
        </div>
        <div className="alert-rule">
          <label className="check">
            <input type="checkbox" checked={rules.billOverdue.on} onChange={(event) => setRules({ billOverdue: { on: event.target.checked } })} />
            <span>A fixed bill in the budget is overdue</span>
          </label>
        </div>
      </div>
      <p className="small mute">
        The drift band is also what Insights uses to say the split needs attention. Phone notifications aren&apos;t available yet; alerts show when you open Miradhana.
      </p>
      {dismissedCount > 0 && (
        <button type="button" className="btn sm" onClick={clearDismissals}>
          Bring back {dismissedCount} dismissed or snoozed {dismissedCount === 1 ? "alert" : "alerts"}
        </button>
      )}
    </section>
  );
}
