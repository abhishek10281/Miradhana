"use client";

import { useCallback, useEffect, useState } from "react";
import type { DatabaseLock, DatabaseView } from "@/lib/databaseSettings";
import { useMe } from "@/lib/me";
import { DatabaseForm } from "./DatabaseForm";

const STORAGE_LABEL: Record<DatabaseView["storage"], string> = {
  supabase: "Supabase",
  own: "Your own database",
  local: "Built-in database, saved in a folder on the server",
  memory: "Built-in database, in memory until the server restarts",
};

const KIND_LABEL: Record<NonNullable<DatabaseView["connection"]>["kind"], string> = { postgres: "Postgres", mysql: "MySQL or MariaDB", sqlite: "SQLite" };

/** What either API answers: the install's database, or an invited person's own, which has no storage or origin to name. */
type SectionView = Pick<DatabaseView, "connection" | "lock" | "problem" | "report"> & Partial<Pick<DatabaseView, "storage" | "from">>;

/** Where the data is, naming the product of your own database: from its last answer, or from the address when it doesn't answer. */
const keptIn = ({ storage, report, connection }: SectionView) => {
  if (storage && storage !== "own") return STORAGE_LABEL[storage];
  return connection ? `${report?.version ?? KIND_LABEL[connection.kind]}, your own database` : storage ? STORAGE_LABEL[storage] : "Nowhere yet. Connect a database to start.";
};

const SELF_HOSTING = "https://github.com/abhishek10281/Miradhana/blob/main/docs/self-hosting.md";

/** Why the database can't be changed here, and what to do instead. */
function LockNote({ lock, personal }: { lock: DatabaseLock; personal: boolean }) {
  if (personal) return <>Saving a connection needs an encryption key on the server first. Ask the person who invited you to set it up.</>;
  switch (lock) {
    case "environment":
      return <>It&apos;s set on the server, so it&apos;s changed there, not here.</>;
    case "open":
      return (
        <>
          Anyone can open this install without signing in, so its database can&apos;t be changed here. Set up Google sign-in first, or on a private network set <code>MIRADHANA_ALLOW_OPEN=true</code>. <a href={SELF_HOSTING}>How to set it up</a>
        </>
      );
    case "no-key":
      return (
        <>
          Your connection string is saved encrypted, which needs a key. Set <code>MIRADHANA_ENCRYPTION_KEY</code> on the server to the output of <code>openssl rand -base64 32</code>, then restart.
        </>
      );
    case "no-disk":
      return (
        <>
          This host doesn&apos;t keep files, so Miradhana can&apos;t save a connection from here. Add it to the host&apos;s environment variables as <code>MIRADHANA_DATABASE_URL</code>, marked secret, then redeploy. <a href={SELF_HOSTING}>How to set it up</a>
        </>
      );
  }
}

/**
 * Settings → Database: the database in use and whether it answers, a form to
 * connect your own by connection string, and Disconnect. The password
 * is never sent back, so changing anything means pasting the string again.
 * `personal` shows an invited person their own database instead of the install's.
 */
export function DatabaseSection({ personal = false }: { personal?: boolean }) {
  const address = personal ? "/api/me/database" : "/api/settings/database";
  const loadMe = useMe((state) => state.load);
  const [view, setView] = useState<SectionView | null>(null);
  const [failed, setFailed] = useState(false);
  const [editing, setEditing] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const response = await fetch(address, { cache: "no-store" });
      if (!response.ok) throw new Error(String(response.status));
      setView((await response.json()) as SectionView);
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, [address]);
  useEffect(() => {
    load();
  }, [load]);

  /** Everything on screen came from the old database, so start again with a full page load. */
  const switched = () => window.location.reload();

  const disconnect = async () => {
    setBusy(true);
    setError(null);
    const response = await fetch(address, { method: "DELETE" }).catch(() => null);
    if (response?.ok) {
      await loadMe();
      return switched();
    }
    const answer = (await response?.json().catch(() => null)) as { error?: string } | null;
    setError(answer?.error ?? "Couldn't disconnect. Try again.");
    setBusy(false);
  };

  if (!view)
    return (
      <section className="panel settings-block" aria-labelledby="database-h" aria-busy={!failed}>
        <h2 id="database-h">Database</h2>
        {failed ? <p className="notice bad">Couldn&apos;t load the database settings. Reload to try again.</p> : <p className="mute">Checking the connection…</p>}
      </section>
    );

  const { connection, report, lock } = view;
  const saved = personal ? Boolean(connection || view.problem) : view.from === "settings";
  const status = view.problem ? { tone: "bad", label: "Not connected" } : connection ? { tone: "ok", label: "Connected" } : { tone: "", label: personal ? "Not connected" : "Built in" };
  return (
    <section className="panel settings-block" aria-labelledby="database-h">
      <div className="panel-head">
        <h2 id="database-h">Database</h2>
        <span className={`pill ${status.tone}`}>{status.label}</span>
      </div>
      <dl className="kv">
        <div>
          <dt>Data is kept in</dt>
          <dd>{keptIn(view)}</dd>
        </div>
        {connection?.kind === "sqlite" && (
          <div>
            <dt>File on the server</dt>
            <dd className="wrap-anywhere">{connection.database}</dd>
          </div>
        )}
        {connection && connection.kind !== "sqlite" && (
          <>
            <div>
              <dt>Server</dt>
              <dd className="wrap-anywhere">{view.storage === "supabase" ? connection.host : `${connection.host}:${connection.port}/${connection.database}`}</dd>
            </div>
            <div>
              <dt>Signs in as</dt>
              <dd className="wrap-anywhere">{connection.user}</dd>
            </div>
            <div>
              <dt>Connection</dt>
              <dd>{connection.encrypted ? "Encrypted, certificate checked" : "Not encrypted, private network only"}</dd>
            </div>
          </>
        )}
        {report && (
          <div>
            <dt>Last check</dt>
            <dd>
              Answered in {report.milliseconds} ms
            </dd>
          </div>
        )}
      </dl>
      {view.problem && (
        <p className="notice bad" role="alert">
          {view.problem}
        </p>
      )}
      {report && report.pending.length > 0 && (
        <p className="notice">
          {report.pending.length === 1 ? "One table update is" : `${report.pending.length} table updates are`} waiting. {saved ? "Paste the connection string again to apply them." : <>Run <code>npm run db:migrate</code> against it.</>}
        </p>
      )}
      {lock && (
        <p className="notice">
          <LockNote lock={lock} personal={personal} />
        </p>
      )}
      {!lock && !editing && !confirming && (
        <div className="row-actions">
          <button type="button" className={`btn ${saved ? "" : "primary"}`} onClick={() => setEditing(true)}>
            {saved ? "Replace" : "Connect your own database"}
          </button>
          {saved && (
            <button type="button" className="btn ghost danger" onClick={() => setConfirming(true)}>
              Disconnect
            </button>
          )}
        </div>
      )}
      {editing && <DatabaseForm personal={personal} onConnected={switched} onCancel={() => setEditing(false)} />}
      {/* A saved connection can be forgotten even when nothing can be saved any more (the key is gone, say). */}
      {saved && lock && !confirming && (
        <div className="row-actions">
          <button type="button" className="btn ghost danger" onClick={() => setConfirming(true)}>
            Disconnect
          </button>
        </div>
      )}
      {confirming && (
        <div className="notice stack" role="alert">
          <span>Miradhana forgets the connection string{personal ? ", and shows nothing until you connect again" : " and goes back to its built-in database"}. Your data stays in {connection?.host || connection?.database || "your database"} and shows again when you reconnect.</span>
          <span className="row">
            <button type="button" className="btn sm primary danger-fill" disabled={busy} onClick={disconnect}>
              {busy ? "Disconnecting…" : "Disconnect"}
            </button>
            <button type="button" className="btn sm ghost" disabled={busy} onClick={() => setConfirming(false)}>
              Cancel
            </button>
          </span>
        </div>
      )}
      {error && (
        <p className="field-error" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}
