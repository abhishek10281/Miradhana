"use client";

import { useRef, useState } from "react";
import type { DatabaseReport } from "@/lib/databaseSettings";

interface ConnectAnswer {
  error?: string;
  needsTables?: boolean;
  report?: DatabaseReport;
}

/** One kind of database to choose from: how its address looks, where to find it, and which addresses belong to it. */
interface DatabaseChoice {
  id: "postgres" | "mysql" | "mariadb" | "sqlite";
  label: string;
  scheme: RegExp;
  example: string;
  hint: string;
}

const CHOICES: DatabaseChoice[] = [
  { id: "postgres", label: "Postgres", scheme: /^postgres(ql)?:/i, example: "postgresql://user:password@host:5432/database", hint: "In Supabase, copy it from Connect → Session pooler." },
  { id: "mysql", label: "MySQL", scheme: /^mysql:/i, example: "mysql://user:password@host:3306/database", hint: "Create an empty database for Miradhana first." },
  { id: "mariadb", label: "MariaDB", scheme: /^mariadb:/i, example: "mariadb://user:password@host:3306/database", hint: "Create an empty database for Miradhana first." },
  { id: "sqlite", label: "SQLite", scheme: /^sqlite:/i, example: "miradhana.db", hint: "Miradhana makes the file in its own folder on this server." },
];

/**
 * The form that connects a SQL database: which kind, its connection string
 * (hidden like a password; a pasted one picks its own kind) or file name, an optional CA certificate, then Test and Connect. When the
 * database has no Miradhana tables yet, it asks before creating them. What was
 * typed lives only in this form and goes when it closes. `personal` is an
 * invited person connecting their own, where a file on the server is no choice.
 */
export function DatabaseForm({ personal = false, onConnected, onCancel }: { personal?: boolean; onConnected: () => void; onCancel: () => void }) {
  const choices = personal ? CHOICES.filter((option) => option.id !== "sqlite") : CHOICES;
  const address = personal ? "/api/me/database" : "/api/settings/database";
  const [choice, setChoice] = useState(CHOICES[0]);
  const [url, setUrl] = useState("");
  const field = useRef<HTMLInputElement>(null);
  const isFile = choice.id === "sqlite";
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

  const type = (text: string) => {
    setUrl(text);
    const pasted = choices.find((option) => option.scheme.test(text.trim()));
    if (pasted) setChoice(pasted);
    changed();
  };

  const send = async (step: "test" | "connect", createTables = false) => {
    const typed = url.trim();
    if (!typed) {
      setError(isFile ? "Type a name for the file first, such as miradhana.db." : "Paste your database's connection string first.");
      return field.current?.focus();
    }
    const connection = isFile && !choice.scheme.test(typed) ? `sqlite:${typed}` : typed;
    setBusy(step);
    setError(null);
    const response = await fetch(step === "test" ? `${address}/test` : address, {
      method: step === "test" ? "POST" : "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ url: connection, certificate: (!isFile && certificate) || undefined, createTables }),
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
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        send("connect");
      }}
    >
      <div className="seg" role="group" aria-label="Kind of database">
        {choices.map((option) => (
          <button
            key={option.id}
            type="button"
            aria-pressed={option.id === choice.id}
            onClick={() => {
              // A pasted address goes with its kind, so its password never lands in the visible file name field.
              if (option.id !== choice.id) setUrl("");
              setChoice(option);
              changed();
            }}
          >
            {option.label}
          </button>
        ))}
      </div>
      <label className="field">
        <span>{isFile ? "File name" : "Connection string"}</span>
        <input
          ref={field}
          type={shown || isFile ? "text" : "password"}
          value={url}
          onChange={(event) => type(event.target.value)}
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          aria-describedby="database-url-help"
          aria-invalid={Boolean(error)}
          required
        />
      </label>
      {error && (
        <p className="field-error" role="alert">
          {error}
        </p>
      )}
      {!isFile && (
        <label className="row small">
          <input type="checkbox" checked={shown} onChange={(event) => setShown(event.target.checked)} />
          Show it
        </label>
      )}
      <p id="database-url-help" className="small mute">
        {isFile ? "For example" : "It looks like"} <code className="wrap-anywhere">{choice.example}</code>. {choice.hint}
      </p>
      <p className="small mute">{isFile ? "The file isn't encrypted, so protect the server's disk." : "It's saved encrypted and never shown again."} {personal ? "It has to accept connections from the internet." : "Your current data isn't copied over."}</p>
      {!isFile && (
        <details open={certificateOpen} onToggle={(event) => setCertificateOpen(event.currentTarget.open)}>
          <summary className="small">{choice.id === "postgres" ? "Add a server certificate (Supabase needs one)" : "Add a server certificate"}</summary>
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
          <p className="small mute">Paste the text of the CA file from your provider.{choice.id === "postgres" && " In Supabase it's under Project settings → Database → SSL configuration."}</p>
        </details>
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
          <button type="submit" className="btn primary" disabled={busy !== null}>
            {busy === "connect" ? "Connecting…" : "Connect"}
          </button>
          <button type="button" className="btn" disabled={busy !== null} onClick={() => send("test")}>
            {busy === "test" ? "Testing…" : "Test"}
          </button>
          <button type="button" className="btn ghost" disabled={busy !== null} onClick={onCancel}>
            Cancel
          </button>
        </div>
      )}
    </form>
  );
}
