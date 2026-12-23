"use client";

import { useCallback, useEffect, useState } from "react";
import type { EncryptionView } from "@/lib/secretsStore";
import { useToast } from "@/components/Toast";

const SOURCE_LABEL = { key: "MIRADHANA_ENCRYPTION_KEY on the server", "auth-secret": "Made from AUTH_SECRET on the server" } as const;

const secrets = (count: number) => `${count} ${count === 1 ? "secret" : "secrets"}`;

/**
 * Settings → Database → Encryption: where the key lives, how many broker and
 * database secrets are saved, and Encrypt again after the key was changed.
 * Shows counts only; no secret or key ever reaches the page.
 */
export function EncryptionSection() {
  const toast = useToast();
  const [view, setView] = useState<EncryptionView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const request = useCallback(async (method: "GET" | "POST") => {
    const response = await fetch("/api/settings/encryption", { method, cache: "no-store" }).catch(() => null);
    const answer = (await response?.json().catch(() => null)) as (EncryptionView & { encrypted?: number; error?: string }) | null;
    if (!response?.ok || !answer) {
      setError(answer?.error ?? "Couldn't check the encryption. Reload to try again.");
      return null;
    }
    setError(null);
    setView(answer);
    return answer;
  }, []);
  useEffect(() => {
    request("GET");
  }, [request]);

  const again = async () => {
    setBusy(true);
    const answer = await request("POST");
    if (answer) toast({ message: `Encrypted ${secrets(answer.encrypted ?? 0)} again.` });
    setBusy(false);
  };

  const total = view ? view.counts.current + view.counts.outdated + view.counts.unreadable : 0;
  return (
    <section className="panel settings-block" aria-labelledby="encryption-h">
      <div className="panel-head">
        <h2 id="encryption-h">Encryption</h2>
        {view && <span className={`pill ${view.source ? "ok" : "warn"}`}>{view.source ? "On" : "No key yet"}</span>}
      </div>
      <p className="mute measure">Broker keys, sign-in tokens and your database connection are encrypted before they&apos;re saved, each with a key of its own. The master key stays on the server, apart from what it protects.</p>
      {error && (
        <p className="field-error" role="alert">
          {error}
        </p>
      )}
      {!view && !error && <p className="mute">Checking…</p>}
      {view && !view.source && (
        <p className="notice">
          Brokers that sign in and your own database need a key first. Set <code>MIRADHANA_ENCRYPTION_KEY</code> on the server to the output of <code>openssl rand -base64 32</code>, then restart.
        </p>
      )}
      {view?.source && (
        <dl className="kv">
          <div>
            <dt>Master key</dt>
            <dd>{SOURCE_LABEL[view.source]}</dd>
          </div>
          <div>
            <dt>Saved here</dt>
            <dd>{total ? secrets(total) : "Nothing yet"}</dd>
          </div>
        </dl>
      )}
      {view && view.counts.outdated > 0 && (
        <div className="row-actions">
          <p className="small mute">{secrets(view.counts.outdated)} still {view.counts.outdated === 1 ? "uses" : "use"} an earlier key or format.</p>
          <button type="button" className="btn sm" disabled={busy} onClick={again}>
            {busy ? "Encrypting…" : "Encrypt again"}
          </button>
        </div>
      )}
      {view && view.counts.unreadable > 0 && (
        <p className="notice bad">
          {secrets(view.counts.unreadable)} can&apos;t be opened with this server&apos;s key. Put the earlier key in <code>MIRADHANA_ENCRYPTION_KEY_PREVIOUS</code>, or connect those brokers again.
        </p>
      )}
    </section>
  );
}
