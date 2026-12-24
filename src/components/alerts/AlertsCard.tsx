"use client";

import { AppLink } from "@/components/AppLink";
import { useAlerts } from "@/lib/useAlerts";
import { useSettings } from "@/lib/store";
import { useUndoable } from "@/lib/undo";

/**
 * Overview card: open alerts (a fund down, drift past the rebalancing band, a
 * missed SIP, an overdue bill), each with snooze and dismiss. Hidden when
 * there are none. Rules and thresholds are in Settings → Alerts.
 */
export function AlertsCard() {
  const { visible } = useAlerts();
  const dismissAlert = useSettings((state) => state.dismissAlert);
  const undoable = useUndoable();
  if (!visible.length) return null;
  return (
    <section className="section alerts-section" aria-labelledby="alerts-h">
      <div className="section-head">
        <h2 id="alerts-h">Alerts</h2>
        <AppLink href="/settings#alerts" className="small">
          Alert settings
        </AppLink>
      </div>
      <ul className="alerts">
        {visible.map((alert) => (
          <li key={alert.id} className="alert-row">
            <span className="alert-mark" aria-hidden />
            <AppLink href={alert.href} className="alert-title">
              {alert.title}
            </AppLink>
            <span className="small mute">{alert.detail}</span>
            <div className="alert-actions">
              <select className="btn sm" aria-label={`Snooze: ${alert.title}`} value="" onChange={(event) => undoable(event.target.value === "1" ? "Snoozed until tomorrow" : "Snoozed for a week", () => dismissAlert(alert.id, Number(event.target.value)))}>
                <option value="" disabled>
                  Snooze
                </option>
                <option value="1">For a day</option>
                <option value="7">For a week</option>
              </select>
              <button type="button" className="btn ghost sm" onClick={() => undoable("Alert dismissed", () => dismissAlert(alert.id, null))}>
                Dismiss
              </button>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
