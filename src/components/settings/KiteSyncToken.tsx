"use client";

import { useCallback, useEffect, useState } from "react";
import { fmtDate } from "@/lib/format";
import { useToast } from "@/components/Toast";

interface TokenStatus {
  configured?: boolean;
  active?: boolean;
  hint?: string;
  createdAt?: string;
  lastUsedAt?: string;
  token?: string;
  error?: string;
}

/**
 * Settings → Kite sync token: create, replace or revoke the personal token the
 * kite-sync agent (or a script) uses to send holdings pulled from Kite to
 * /api/portfolio/ingest. Shown once; Miradhana keeps only its hash. A sync is
 * written to the database only when something changed.
 */
export function KiteSyncToken() {
  const toast = useToast();
  const [status, setStatus] = useState<TokenStatus | null>(null);
  const [newToken, setNewToken] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState<"replace" | "revoke" | null>(null);
  const [origin, setOrigin] = useState("");

  const load = useCallback(async () => {
    try {
      const response = await fetch("/api/portfolio/sync-token", { cache: "no-store" });
      setStatus(await response.json());
    } catch {
      setStatus({ error: "Couldn't reach Miradhana." });
    }
  }, []);

  useEffect(() => {
    setOrigin(window.location.origin);
    load();
  }, [load]);

  const create = async () => {
    setBusy(true);
    setConfirming(null);
    try {
      const response = await fetch("/api/portfolio/sync-token", { method: "POST" });
      const result: TokenStatus = await response.json();
      if (!response.ok || !result.token) throw new Error(result.error);
      setNewToken(result.token);
      setStatus(result);
    } catch {
      toast({ message: "Couldn't make a Kite sync token. Try again." });
    } finally {
      setBusy(false);
    }
  };

  const revoke = async () => {
    setBusy(true);
    setConfirming(null);
    try {
      const response = await fetch("/api/portfolio/sync-token", { method: "DELETE" });
      if (!response.ok) throw new Error();
      setNewToken(null);
      setStatus({ configured: true, active: false });
      toast({ message: "Kite sync token revoked." });
    } catch {
      toast({ message: "Couldn't revoke the token. Try again." });
    } finally {
      setBusy(false);
    }
  };

  const copy = async (text: string, what: string) => {
    try {
      await navigator.clipboard.writeText(text);
      toast({ message: `Copied the ${what}` });
    } catch {
      toast({ message: "Couldn't copy. Select the text and copy it instead." });
    }
  };

  const endpoint = `${origin}/api/portfolio/ingest`;

  return (
    <section className="panel settings-block" aria-labelledby="kite-sync-heading">
      <h2 id="kite-sync-heading">Kite sync token</h2>
      <p className="small mute" style={{ marginTop: 0 }}>
        Lets the kite-sync agent, or a script you run, save holdings it pulled from Kite without your browser. Miradhana writes to the database only when something changed: holdings, units, money put in, or the value on a new day.
      </p>
      {status === null ? (
        <p className="small mute">Checking…</p>
      ) : status.configured === false || status.error ? (
        <div className="empty">
          <strong>Not available here</strong>
          {status.error ?? "Kite sync needs the database."}
        </div>
      ) : (
        <div className="stack">
          <div className="row" style={{ justifyContent: "space-between" }}>
            <span className="row small">
              <span className={`pill${status.active ? " ok" : ""}`}>{status.active ? "On" : "Off"}</span>
              <span className="mute">
                {status.active
                  ? `Token ending …${status.hint}, made ${status.createdAt ? fmtDate(status.createdAt) : "—"}; ${status.lastUsedAt ? `last saved a change ${fmtDate(status.lastUsedAt)}` : "no change saved yet"}`
                  : "No Kite sync token."}
              </span>
            </span>
            <span className="row">
              {!status.active && (
                <button type="button" className="btn primary sm" disabled={busy} onClick={create}>
                  Make a token
                </button>
              )}
              {status.active && confirming === null && (
                <>
                  <button type="button" className="btn sm" disabled={busy} onClick={() => setConfirming("replace")}>
                    Replace token
                  </button>
                  <button type="button" className="btn ghost sm" disabled={busy} onClick={() => setConfirming("revoke")}>
                    Revoke
                  </button>
                </>
              )}
            </span>
          </div>

          {confirming && (
            <div className="row small" role="alert" style={{ justifyContent: "space-between", padding: 12, borderRadius: "var(--radius-sm)", background: "var(--surface-2)" }}>
              <span>{confirming === "replace" ? "The old token stops working; give the new one to the kite-sync agent." : "Kite sync stops until you make a new token. Saved snapshots stay."}</span>
              <span className="row">
                <button type="button" className="btn primary sm" disabled={busy} onClick={confirming === "replace" ? create : revoke}>
                  {confirming === "replace" ? "Replace it" : "Revoke it"}
                </button>
                <button type="button" className="btn ghost sm" onClick={() => setConfirming(null)}>
                  Cancel
                </button>
              </span>
            </div>
          )}

          {newToken && (
            <div className="stack" style={{ padding: 12, borderRadius: "var(--radius-sm)", background: "var(--accent-soft)" }}>
              <strong className="small">Copy this token now. It won&apos;t be shown again.</strong>
              <span className="copyrow">
                <code aria-label="Your new Kite sync token">{newToken}</code>
                <button type="button" className="btn sm" onClick={() => copy(newToken, "token")}>
                  Copy token
                </button>
              </span>
              <span className="small">Keep it private: anyone with it can add snapshots to your history (but not read anything). If it leaks, replace it.</span>
            </div>
          )}

          <span className="copyrow small">
            <span className="mute">Address</span>
            <code>{endpoint}</code>
            <button type="button" className="btn ghost sm" onClick={() => copy(endpoint, "address")}>
              Copy
            </button>
          </span>
        </div>
      )}
    </section>
  );
}
