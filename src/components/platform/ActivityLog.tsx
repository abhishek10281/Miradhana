"use client";

import { useEffect, useState } from "react";
import { describeAudit, type AuditEntry } from "@/lib/audit";
import { useMe } from "@/lib/me";

/** Settings → Activity: sign-ins, Kite connections, invites, exports and deletions. Owners see everyone's; others see their own. */
export function ActivityLog() {
  const me = useMe((state) => state.me);
  const [data, setData] = useState<{ configured: boolean; entries: AuditEntry[]; everyone: boolean; error?: string } | null>(null);
  const [mine, setMine] = useState(false);
  useEffect(() => {
    if (!me) return;
    fetch(`/api/audit?limit=50${mine ? "&mine=1" : ""}`, { cache: "no-store" })
      .then((response) => (response.ok ? response.json() : null))
      .then(setData)
      .catch(() => setData(null));
  }, [me, mine]);
  if (!me) return null;
  return (
    <section className="panel settings-block" aria-labelledby="activity-h">
      <div className="panel-head">
        <h2 id="activity-h">Activity</h2>
        {me.owner ? (
          <div className="chips" role="group" aria-label="Whose activity">
            <button type="button" className={`chip${!mine ? " on" : ""}`} aria-pressed={!mine} onClick={() => setMine(false)}>
              Everyone
            </button>
            <button type="button" className={`chip${mine ? " on" : ""}`} aria-pressed={mine} onClick={() => setMine(true)}>
              Only me
            </button>
          </div>
        ) : (
          <span className="small mute">Your sign-ins, Kite connections and exports</span>
        )}
      </div>
      {!data ? (
        <p className="mute">Loading…</p>
      ) : data.error ? (
        <p className="mute">{data.error}</p>
      ) : !data.configured ? (
        <p className="mute">Activity is recorded once the database is connected.</p>
      ) : !data.entries.length ? (
        <p className="mute">Nothing recorded yet.</p>
      ) : (
        <ul className="log-list">
          {data.entries.map((entry) => (
            <li key={entry.id}>
              <div className="check-head">
                <span className="check-label">{describeAudit(entry)}</span>
                <span className="small mute">{new Date(entry.at).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</span>
              </div>
              {data.everyone && <p className="small mute">{entry.actor}</p>}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
