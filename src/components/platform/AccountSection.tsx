"use client";

import { useState } from "react";
import { useMe } from "@/lib/me";

const DOWNLOADS = [
  { format: "json", label: "Everything (JSON)", hint: "every table, Kite keys and tokens left out" },
  { format: "holdings", label: "Holdings (CSV)", hint: "latest snapshot" },
  { format: "history", label: "Money in and out (CSV)", hint: "since tracking began" },
] as const;

/** Settings → Account: who you're signed in as, data downloads, and deleting the account after typing your email. */
export function AccountSection() {
  const me = useMe((state) => state.me);
  const [confirming, setConfirming] = useState(false);
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // The demo has no account to export or delete.
  if (!me || me.access === "demo") return null;

  const matches = typed.trim().toLowerCase() === me.email.toLowerCase();
  const remove = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!matches) return;
    setBusy(true);
    setError(null);
    const response = await fetch("/api/account", { method: "DELETE", headers: { "content-type": "application/json" }, body: JSON.stringify({ confirm: typed }) }).catch(() => null);
    const body = (await response?.json().catch(() => ({}))) as { error?: string } | undefined;
    if (!response?.ok) {
      setBusy(false);
      setError(body?.error ?? "Couldn't delete your account. Try again.");
      return;
    }
    // The server has ended the session; drop this browser's copy too.
    try {
      localStorage.removeItem("miradhana-v1");
    } catch {
      // storage may be unavailable
    }
    window.location.assign("/welcome");
  };

  return (
    <section className="panel settings-block" aria-labelledby="acct-h">
      <h2 id="acct-h">Account</h2>
      <p className="mute">
        Signed in as <b className="ink2">{me.email}</b>
        {me.owner ? " · owner" : ""}. Your planner settings and preferences are saved to your account and follow you across devices.
      </p>

      <h3 className="subhead">Download your data</h3>
      <div className="download-row">
        {DOWNLOADS.map((download) => (
          <a key={download.format} className="btn sm" href={`/api/account/export?format=${download.format}`} download>
            {download.label}
          </a>
        ))}
      </div>
      <p className="small mute">{DOWNLOADS.map((download) => `${download.label}: ${download.hint}`).join(" · ")}.</p>

      <h3 className="subhead">Delete account</h3>
      {!confirming ? (
        <div>
          <p className="small mute">Removes everything Miradhana stores for you: portfolio history, settings, logs, Kite connections and your invite. This can&apos;t be undone.</p>
          <button className="btn ghost danger" type="button" onClick={() => setConfirming(true)}>
            Delete my account…
          </button>
        </div>
      ) : (
        <form className="delete-form" onSubmit={remove}>
          <label className="field">
            <span>Type your email to confirm</span>
            <input type="email" autoComplete="off" value={typed} onChange={(event) => setTyped(event.target.value)} placeholder={me.email} aria-describedby="delete-help" />
          </label>
          <p id="delete-help" className="small mute">
            Download your data first if you want to keep it.{me.owner ? " As an owner you can still sign in until you're removed from MIRADHANA_OWNER_EMAILS." : ""}
          </p>
          {error && (
            <p className="field-error" role="alert">
              {error}
            </p>
          )}
          <div className="row">
            <button className="btn primary danger-fill" type="submit" disabled={!matches || busy}>
              {busy ? "Deleting…" : "Delete everything"}
            </button>
            <button
              className="btn ghost"
              type="button"
              onClick={() => {
                setConfirming(false);
                setTyped("");
                setError(null);
              }}
            >
              Cancel
            </button>
          </div>
        </form>
      )}
    </section>
  );
}
