"use client";

import { useCallback, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { brokerDefinition, isBrokerId, STATUS_LABEL, type BrokerConnectionView, type BrokerId, type ConnectionStatus, type Connector } from "@/lib/brokers";
import { inr } from "@/lib/format";
import { useMe } from "@/lib/me";
import { usePortfolioStore } from "@/lib/portfolio";
import { useToast } from "@/components/Toast";
import { BrokerPills } from "@/components/brokers/BrokerPills";
import { BrokerUpload } from "./BrokerUpload";
import { CasUpload } from "./CasUpload";

/** `GET /api/brokers`, as this section reads it. */
interface BrokersAnswer {
  connections: BrokerConnectionView[];
  connectors: Connector[];
  demo: boolean;
  needsMigration: string | null;
  ready: { database: boolean; encryption: boolean };
}

/** What a broker sign-in came back with (`?broker=<code>&which=<broker>`). */
const SIGN_IN_MESSAGES: Record<string, { text: (label: string) => string; bad?: boolean }> = {
  connected: { text: (label) => `${label} connected. Its holdings are now part of your portfolio.` },
  cancelled: { text: (label) => `${label} sign-in was cancelled.`, bad: true },
  "state-mismatch": { text: (label) => `That ${label} sign-in link had expired. Try again.`, bad: true },
  failed: { text: (label) => `${label} didn't accept the sign-in. Try again.`, bad: true },
  unavailable: { text: (label) => `${label}'s sign-in service didn't respond. Try again in a minute.`, bad: true },
  "setup-missing": { text: (label) => `${label} sign-in needs a database and an encryption key on the server first.`, bad: true },
};

const STATUS_TONE: Record<ConnectionStatus, string> = { connected: "ok", uploaded: "ok", expired: "warn", "no-holdings-tool": "warn", error: "bad", demo: "" };

const METHOD_WORDS: Record<Connector["method"], string> = { "mcp-oauth": "Sign in on the broker's page", "api-key": "Your own API keys", upload: "Upload a file" };

const when = (iso: string) => new Date(iso).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

/** Where "Connect" or "Sign in again" goes for a broker that signs in on its own page; null when it connects another way. */
function signInHref(broker: BrokerId, connectionId: string | null, kiteMcpOn: boolean): string | null {
  const next = encodeURIComponent("/settings/brokers");
  if (broker === "zerodha") {
    if (connectionId === "zerodha-app" || !kiteMcpOn) return "#kite";
    return `/api/kite-mcp/login?next=${next}`;
  }
  if (brokerDefinition(broker).method === "mcp-oauth") return `/api/brokers/${broker}/login?next=${next}`;
  return null;
}

/**
 * Settings → Brokers: every connection (Zerodha, Groww, Angel One uploads,
 * manual holdings) with its pill, status, account, holdings and last sync,
 * Sync now and Disconnect; and Add a broker for the brokers this install
 * offers. Every connection is read-only. On the public demo the connections
 * are made up and the buttons are off.
 */
export function BrokersSection() {
  const params = useSearchParams();
  const me = useMe((state) => state.me);
  const loadMe = useMe((state) => state.load);
  const reloadPortfolio = usePortfolioStore((state) => state.load);
  const toast = useToast();
  const [data, setData] = useState<BrokersAnswer | null>(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [uploading, setUploading] = useState<BrokerId | null>(null);
  const [error, setError] = useState<string | null>(null);

  const which = params.get("which");
  const signIn = SIGN_IN_MESSAGES[params.get("broker") ?? ""];
  const flash = signIn && which ? { text: signIn.text(isBrokerId(which) ? brokerDefinition(which).label : "The broker"), bad: signIn.bad } : null;

  const refresh = useCallback(async () => {
    try {
      const response = await fetch("/api/brokers", { cache: "no-store" });
      if (!response.ok) throw new Error(String(response.status));
      setData((await response.json()) as BrokersAnswer);
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  useEffect(() => {
    if (params.get("broker") === "connected") reloadPortfolio();
    if (params.get("broker")) document.getElementById("brokers")?.scrollIntoView({ block: "start" });
  }, [params, reloadPortfolio]);

  const afterChange = async () => {
    await Promise.all([refresh(), reloadPortfolio({ quiet: true }), loadMe()]);
  };

  const sync = async (id?: string) => {
    setBusy(id ?? "all");
    setError(null);
    try {
      const response = await fetch("/api/brokers/sync", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(id ? { id } : {}) });
      const answer = (await response.json().catch(() => ({}))) as { live?: boolean; liveBrokers?: BrokerId[]; error?: string };
      if (!response.ok) setError(answer.error ?? "Couldn't sync. Try again.");
      else toast({ message: answer.live ? "Synced. Your portfolio is up to date." : "The broker didn't send fresh holdings. Check its status below." });
      await afterChange();
    } catch {
      setError("Couldn't reach Miradhana. Try again.");
    }
    setBusy(null);
  };

  const disconnect = async (connection: BrokerConnectionView) => {
    const label = brokerDefinition(connection.broker).label;
    if (!window.confirm(`Disconnect ${label} (${connection.via})? Its holdings leave your current portfolio; your history keeps them.`)) return;
    setBusy(connection.id);
    setError(null);
    try {
      const response = await fetch(`/api/brokers?id=${encodeURIComponent(connection.id)}`, { method: "DELETE" });
      const answer = (await response.json().catch(() => ({}))) as Partial<BrokersAnswer> & { error?: string };
      if (!response.ok) setError(answer.error ?? "Couldn't disconnect. Try again.");
      else toast({ message: `${label} disconnected.` });
      await afterChange();
    } catch {
      setError("Couldn't reach Miradhana. Try again.");
    }
    setBusy(null);
  };

  if (!data) {
    return (
      <section id="brokers" className="panel settings-block" aria-labelledby="brokers-h">
        <div className="panel-head">
          <h2 id="brokers-h">Brokers</h2>
        </div>
        <p className="mute">{failed ? "Couldn't load your brokers. Refresh to try again." : "Loading your brokers…"}</p>
      </section>
    );
  }

  const kiteMcpOn = Boolean(me?.dataSources.includes("kite-mcp"));
  const setupMissing = !data.ready.database || !data.ready.encryption;
  const syncable = data.connections.filter((connection) => connection.canSync);

  return (
    <section id="brokers" className="panel settings-block" aria-labelledby="brokers-h">
      <div className="panel-head">
        <h2 id="brokers-h">Brokers</h2>
        <span className="small mute">One portfolio from every broker you connect · read-only, never places orders</span>
      </div>
      {flash && (
        <p className={`notice ${flash.bad ? "bad" : "ok"}`} role="status">
          {flash.text}
        </p>
      )}
      {data.demo && <p className="notice ok">Run your own copy of Miradhana to connect your brokers.</p>}
      {data.needsMigration && (
        <p className="notice bad">
          {me?.owner ? `Apply migration ${data.needsMigration} to your database to connect brokers other than Zerodha.` : "Connecting more brokers needs a database update. Ask the owner to apply the latest migration."}
        </p>
      )}

      {data.connections.length ? (
        <ul className="plug-list broker-list" aria-label="Connected brokers">
          {data.connections.map((connection) => (
            <li key={connection.id}>
              <div>
                <span className="broker-meta">
                  <BrokerPills parts={[{ broker: connection.broker }]} />
                  <span className={`pill ${STATUS_TONE[connection.status]}`}>{STATUS_LABEL[connection.status]}</span>
                  <span className="small mute">{connection.via}</span>
                </span>
                <span className="small">
                  {connection.account ? `${connection.account} · ` : ""}
                  {connection.holdings} {connection.holdings === 1 ? "holding" : "holdings"} · {inr(connection.value)} today
                  {connection.lastSyncedAt ? ` · last synced ${when(connection.lastSyncedAt)}` : " · not synced yet"}
                </span>
                {connection.detail && <span className="small mute">{connection.detail}</span>}
              </div>
              <div className="row-actions">
                {connection.status === "expired" && !data.demo && signInHref(connection.broker, connection.id, kiteMcpOn) && (
                  <a className="btn primary" href={signInHref(connection.broker, connection.id, kiteMcpOn)!}>
                    Sign in again
                  </a>
                )}
                {connection.broker !== "manual" && connection.status !== "uploaded" && (
                  <button type="button" className="btn ghost" disabled={data.demo || !connection.canSync || busy !== null} onClick={() => sync(connection.id)}>
                    {busy === connection.id ? "Syncing…" : "Sync now"}
                  </button>
                )}
                {connection.status === "uploaded" && (
                  <button type="button" className="btn ghost" disabled={data.demo || busy !== null} onClick={() => setUploading(connection.broker)}>
                    Upload again
                  </button>
                )}
                <button type="button" className="btn ghost" disabled={data.demo || !connection.canDisconnect || busy !== null} onClick={() => disconnect(connection)}>
                  {busy === connection.id ? "Working…" : connection.broker === "manual" ? "Remove" : "Disconnect"}
                </button>
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mute" style={{ margin: 0 }}>No brokers connected yet. Pick one below; you can connect several and see them as one portfolio.</p>
      )}
      {syncable.length > 1 && (
        <div className="row-actions">
          <button type="button" className="btn" disabled={busy !== null} onClick={() => sync()}>
            {busy === "all" ? "Syncing every broker…" : "Sync every broker"}
          </button>
        </div>
      )}
      {error && (
        <p className="field-error" role="alert">
          {error}
        </p>
      )}

      {uploading === "cas" && <CasUpload demo={data.demo} onSaved={afterChange} onCancel={() => setUploading(null)} />}
      {uploading && uploading !== "cas" && <BrokerUpload broker={uploading} onSaved={afterChange} onCancel={() => setUploading(null)} />}

      <h3 id="connectors-h" className="small" style={{ margin: "8px 0 0" }}>
        All connectors
      </h3>
      {setupMissing && !data.demo && (
        <p className="small mute" style={{ margin: 0 }}>
          Connecting brokers needs {[!data.ready.database && "a database", !data.ready.encryption && "an encryption key (MIRADHANA_ENCRYPTION_KEY)"].filter(Boolean).join(" and ")} on the server.
        </p>
      )}
      <ul className="connector-list" aria-labelledby="connectors-h">
        {data.connectors.map((connector) => {
          const href = connector.id === "zerodha-app" ? "#kite" : connector.method === "mcp-oauth" ? signInHref(connector.broker, null, kiteMcpOn) : null;
          const blocked = connector.disabled || !connector.on || (setupMissing && connector.method !== "upload") || Boolean(data.needsMigration && connector.broker !== "zerodha");
          const state = !connector.on ? { label: "Off on this install", tone: "warn" } : connector.connected ? { label: "Connected", tone: "ok" } : { label: "Not connected", tone: "" };
          return (
            <li key={connector.id} className={connector.on ? undefined : "off"}>
              <span className="broker-meta">
                <BrokerPills parts={[{ broker: connector.broker }]} />
                <span className={`pill ${state.tone}`}>{state.label}</span>
              </span>
              <strong className="connector-name">{connector.label}</strong>
              <span className="small">{connector.reads}</span>
              <span className="small mute">{METHOD_WORDS[connector.method]}</span>
              {!connector.on ? (
                <p className="small mute">
                  {data.demo ? "On your own copy, add" : "Add"} <code>{connector.dataSource}</code> to <code>MIRADHANA_DATA_SOURCES</code> to switch it on.
                </p>
              ) : connector.connected && connector.method !== "upload" ? null : (
                <div className="row-actions">
                  {connector.method === "upload" ? (
                    <button type="button" className="btn" disabled={blocked} onClick={() => setUploading(connector.broker)}>
                      {connector.broker === "cas" ? "Read a CAS statement" : `Upload ${brokerDefinition(connector.broker).label} holdings`}
                    </button>
                  ) : blocked || !href ? (
                    <button type="button" className="btn primary" disabled>
                      Connect
                    </button>
                  ) : (
                    <a className="btn primary" href={href}>
                      {connector.id === "zerodha-app" ? "Enter your app keys" : `Connect ${brokerDefinition(connector.broker).label}`}
                    </a>
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ul>
      <p className="small mute" style={{ margin: 0 }}>
        Miradhana only reads holdings, positions and your profile; it can&apos;t place, change or cancel orders at any broker. Sign-in tokens are kept encrypted in your database.
      </p>
    </section>
  );
}
