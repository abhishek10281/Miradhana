"use client";

import { useEffect, useState } from "react";
import type { StoredErrorReport } from "@/lib/errorReports";

/** Owners: the most recent errors from browsers and server routes (scrubbed, no user attached). */
export function ErrorList() {
  const [data, setData] = useState<{ configured: boolean; reports: StoredErrorReport[]; error?: string } | null>(null);
  useEffect(() => {
    fetch("/api/errors", { cache: "no-store" })
      .then((response) => (response.ok ? response.json() : null))
      .then(setData)
      .catch(() => setData(null));
  }, []);
  return (
    <section className="panel settings-block" aria-labelledby="errors-h">
      <div className="panel-head">
        <h2 id="errors-h">Recent errors</h2>
        <span className="small mute">Last 50, newest first. Messages are stripped of emails, numbers and tokens.</span>
      </div>
      {!data ? (
        <p className="mute">Loading…</p>
      ) : data.error ? (
        <p className="mute">{data.error}</p>
      ) : !data.configured ? (
        <p className="mute">Errors are recorded once the database is connected.</p>
      ) : !data.reports.length ? (
        <p className="mute">No errors recorded.</p>
      ) : (
        <ul className="log-list">
          {data.reports.map((report) => (
            <li key={report.id}>
              <div className="check-head">
                <span className="check-label">{report.message}</span>
                <span className="pill">{report.source === "server" ? "Server" : "Browser"}</span>
              </div>
              <p className="small mute">
                {new Date(report.at).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}
                {report.path ? ` · ${report.path}` : ""} · {report.kind}
                {report.digest ? ` · ref ${report.digest}` : ""}
              </p>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
