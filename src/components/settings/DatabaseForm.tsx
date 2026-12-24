"use client";

import { useState } from "react";
import type { DatabaseReport } from "@/lib/databaseSettings";

interface ConnectAnswer {
  error?: string;
  needsTables?: boolean;
  report?: DatabaseReport;
}

/**
 * The form that connects a SQL database: the connection string (hidden like a
 * password), an optional CA certificate, then Test and Connect. When the
 * database has no Miradhana tables yet, it asks before creating them. What was
 * typed lives only in this form and goes when it closes.
 */
export function DatabaseForm({ onConnected, onCancel }: { onConnected: () => void; onCancel: () => void }) {
  const [url, setUrl] = useState("");
  const [certificate, setCertificate] = useState("");
  const [certificateOpen, setCertificateOpen] = useState(false);
  const [shown, setShown] = useState(false);
  const [busy, setBusy] = useState<"test" | "connect" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [report, setReport] = useState<DatabaseReport | null>(null);
  const [asking, setAsking] = useState(false);

  const changed = () => {
    setError(null);
    setReport(null);
    setAsking(false);
  };

  const send = async (step: "test" | "connect", createTables = false) => {
    setBusy(step);
    setError(null);
    const response = await fetch(step === "test" ? "/api/settings/database/test" : "/api/settings/database", {
      method: step === "test" ? "POST" : "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ url, certificate: certificate || undefined, createTables }),
    }).catch(() => null);
    const answer = ((await response?.json().catch(() => null)) ?? {}) as ConnectAnswer;
    if (step === "connect" && response?.ok) {
      setUrl("");
      return onConnected();
    }
    setBusy(null);
    setReport(answer.report ?? null);
    setAsking(Boolean(answer.needsTables));
    if (!response) setError("Couldn't reach Miradhana. Try again.");
    else if (!response.ok && !answer.needsTables) {
      setError(answer.error ?? "Couldn't connect. Try again.");
      if (answer.error?.includes("CA certificate")) setCertificateOpen(true);
    }
  };

  return (
    <form
      className="database-form"
      onSubmit={(event) => {
        event.preventDefault();
        send("connect");
      }}
    >
      <label className="field">
        <span>Connection string</span>
        <input
          type={shown ? "text" : "password"}
          value={url}
          onChange={(event) => {
            setUrl(event.target.value);
            changed();
          }}
          placeholder="postgresql:// or mysql://user:password@host/database"
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          aria-describedby="database-url-help"
          aria-invalid={Boolean(error)}
          required
        />
      </label>
      <label className="row small">
        <input type="checkbox" checked={shown} onChange={(event) => setShown(event.target.checked)} />
        Show it
      </label>
      <p id="database-url-help" className="small mute">
        Postgres, MySQL or MariaDB, or <code>sqlite:miradhana.db</code> for a file on this server. For Supabase: Connect → Session pooler. It&apos;s encrypted before it&apos;s saved and never shown again. Your current data isn&apos;t copied over.
      </p>
      <details open={certificateOpen} onToggle={(event) => setCertificateOpen(event.currentTarget.open)}>
        <summary className="small">Add a server certificate (Supabase needs one)</summary>
        <label className="field">
          <span>CA certificate</span>
          <textarea
            rows={4}
            value={certificate}
            onChange={(event) => {
              setCertificate(event.target.value);
              changed();
            }}
            placeholder="-----BEGIN CERTIFICATE-----"
            autoComplete="off"
            spellCheck={false}
          />
        </label>
        <p className="small mute">Paste the text of the CA file from your provider. In Supabase it&apos;s under Project settings → Database → SSL configuration.</p>
      </details>
      {error && (
        <p className="field-error" role="alert">
          {error}
        </p>
      )}
      {report && !error && !asking && (
        <p className="notice ok" role="status">
          It works: {report.version}. {report.strangers.length ? "It already has other tables with Miradhana's names, so use an empty database." : report.pending.length ? "Miradhana's tables aren't there yet; Connect will ask before making them." : "Miradhana's tables are ready."}
        </p>
      )}
      {asking && report ? (
        <div className="notice stack" role="alert">
          <span>
            The connection works. Miradhana needs to {report.pending.length === 1 ? "apply one update to its tables" : `create or update its tables (${report.pending.length} steps)`} in this database before it can use it.
          </span>
          <span className="row">
            <button type="button" className="btn sm primary" disabled={busy !== null} onClick={() => send("connect", true)}>
              {busy ? "Setting up…" : "Set up and connect"}
            </button>
            <button type="button" className="btn sm ghost" disabled={busy !== null} onClick={onCancel}>
              Cancel
            </button>
          </span>
        </div>
      ) : (
        <div className="row-actions">
          <button type="submit" className="btn primary" disabled={!url.trim() || busy !== null}>
            {busy === "connect" ? "Connecting…" : "Connect"}
          </button>
          <button type="button" className="btn" disabled={!url.trim() || busy !== null} onClick={() => send("test")}>
            {busy === "test" ? "Testing…" : "Test only"}
          </button>
          <button type="button" className="btn ghost" disabled={busy !== null} onClick={onCancel}>
            Cancel
          </button>
        </div>
      )}
    </form>
  );
}
