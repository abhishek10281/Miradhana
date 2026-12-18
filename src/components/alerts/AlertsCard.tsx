"use client";

import Link from "next/link";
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
        <Link href="/settings#alerts" className="small">
          Alert settings
        </Link>
      </div>
      <ul className="alerts">
        {visible.map((alert) => (
          <li key={alert.id} className="alert-row">
            <span className="alert-mark" aria-hidden />
            <Link href={alert.href} className="alert-title">
              {alert.title}
            </Link>
            <span className="small mute">{alert.detail}</span>
            <div className="alert-actions">
              <button type="button" className="btn sm" onClick={() => undoable("Snoozed until tomorrow", () => dismissAlert(alert.id, 1))}>
                Snooze a day
              </button>
              <button type="button" className="btn sm" onClick={() => undoable("Snoozed for a week", () => dismissAlert(alert.id, 7))}>
                Snooze a week
              </button>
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
