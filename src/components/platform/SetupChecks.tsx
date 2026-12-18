"use client";

import { useCallback, useEffect, useState } from "react";
import type { CheckStatus, SetupCheck } from "@/lib/setupCheck";
import { StatusPill } from "./StatusPill";

interface SetupResponse {
  summary: Record<CheckStatus, number>;
  sections: { id: string; title: string; checks: SetupCheck[] }[];
  ledgerFound: boolean;
}

/** Renders backticked commands in a fix as code. */
function FixText({ text }: { text: string }) {
  const parts = text.split("`");
  return (
    <>
      {parts.map((part, index) =>
        index % 2 ? (
          // eslint-disable-next-line react/no-array-index-key -- the text is fixed, so position is a stable key
          <code key={index}>{part}</code>
        ) : (
          // eslint-disable-next-line react/no-array-index-key -- as above
          <span key={index}>{part}</span>
        ),
      )}
    </>
  );
}

/** /setup: every check from /api/setup, grouped by section, each with its fix. */
export function SetupChecks() {
  const [report, setReport] = useState<SetupResponse | null>(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setBusy(true);
    try {
      const response = await fetch("/api/setup", { cache: "no-store" });
      if (!response.ok) throw new Error(String(response.status));
      setReport((await response.json()) as SetupResponse);
      setFailed(false);
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  if (failed) return <p className="field-error">Couldn&apos;t run the setup check. Reload to try again.</p>;
  if (!report) return <p className="mute">Checking…</p>;
  const { summary } = report;
  return (
    <div className="setup">
      <div className="panel setup-summary" role="status">
        <p>
          <b>{summary.missing ? `${summary.missing} to fix` : "Nothing missing"}</b>
          <span className="mute">
            {" "}
            · {summary.ok} in place{summary.warn ? ` · ${summary.warn} to check` : ""} · {summary.info} optional or informational
          </span>
        </p>
        <button className="btn sm" type="button" onClick={load} disabled={busy}>
          {busy ? "Checking…" : "Check again"}
        </button>
      </div>
      {report.sections.map((section) => (
        <section key={section.id} className="panel settings-block" aria-labelledby={`setup-${section.id}`}>
          <h2 id={`setup-${section.id}`}>{section.title}</h2>
          <ul className="checks">
            {section.checks.map((check) => (
              <li key={check.id}>
                <div className="check-head">
                  <span className="check-label">{check.label}</span>
                  <StatusPill status={check.status} />
                </div>
                <p className="small mute">
                  <FixText text={check.detail} />
                </p>
                {check.fix && check.status !== "ok" && (
                  <p className="small check-fix">
                    <FixText text={check.fix} />
                  </p>
                )}
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
