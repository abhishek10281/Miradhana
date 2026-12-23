"use client";

import { Fragment, useCallback, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import {
  brokerDefinition,
  isBrokerId,
  STATUS_LABEL,
  type BrokerConnectionView,
  type BrokerId,
  type ConnectionStatus,
  type Connector,
} from "@/lib/brokers";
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
const SIGN_IN_MESSAGES: Record<
  string,
  { text: (label: string) => string; bad?: boolean }
> = {
  connected: {
    text: (label) =>
      `${label} connected. Its holdings are now part of your portfolio.`,
  },
  cancelled: { text: (label) => `${label} sign-in was cancelled.`, bad: true },
  "state-mismatch": {
    text: (label) => `That ${label} sign-in link had expired. Try again.`,
    bad: true,
  },
  failed: {
    text: (label) => `${label} didn't accept the sign-in. Try again.`,
    bad: true,
  },
  unavailable: {
    text: (label) =>
      `${label}'s sign-in service didn't respond. Try again in a minute.`,
    bad: true,
  },
  "setup-missing": {
    text: (label) =>
      `${label} sign-in needs a database and an encryption key on the server first.`,
    bad: true,
  },
};

const STATUS_TONE: Record<ConnectionStatus, string> = {
  connected: "ok",
  uploaded: "ok",
  expired: "warn",
  "no-holdings-tool": "warn",
  error: "bad",
  demo: "",
};

const METHOD_WORDS: Record<Connector["method"], string> = {
  "mcp-oauth": "Sign in on the broker's page",
  "api-key": "Your own API keys",
  upload: "Upload a file",
};

const when = (iso: string) =>
  new Date(iso).toLocaleString("en-IN", {
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
  });

/** Where "Connect" or "Sign in again" goes for a broker that signs in on its own page; null when it connects another way. */
function signInHref(
  broker: BrokerId,
  connectionId: string | null,
  kiteMcpOn: boolean,
): string | null {
  const next = encodeURIComponent("/settings/brokers");
  if (broker === "zerodha") {
    if (connectionId === "zerodha-app" || !kiteMcpOn) return "#kite";
    return `/api/kite-mcp/login?next=${next}`;
  }
  if (brokerDefinition(broker).method === "mcp-oauth")
    return `/api/brokers/${broker}/login?next=${next}`;
  return null;
}

/**
 * Settings → Brokers in two panels: Your brokers (every connection with its
 * pill, status, account, holdings and last sync, Sync now, Upload again and
 * Disconnect, under a one-line total) and Add a broker (the connectors this
 * install switches on, each with its action; the rest folded under "off on
 * this install" with the setting that switches them on). Every connection is
 * read-only. On the public demo the connections are made up and their buttons
 * are left out.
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
  const flash =
    signIn && which
      ? {
          text: signIn.text(
            isBrokerId(which) ? brokerDefinition(which).label : "The broker",
          ),
          bad: signIn.bad,
        }
      : null;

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
    if (params.get("broker"))
      document.getElementById("brokers")?.scrollIntoView({ block: "start" });
  }, [params, reloadPortfolio]);

  const afterChange = async () => {
    await Promise.all([refresh(), reloadPortfolio({ quiet: true }), loadMe()]);
  };

  const sync = async (id?: string) => {
    setBusy(id ?? "all");
    setError(null);
    try {
      const response = await fetch("/api/brokers/sync", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(id ? { id } : {}),
      });
      const answer = (await response.json().catch(() => ({}))) as {
        live?: boolean;
        liveBrokers?: BrokerId[];
        error?: string;
      };
      if (!response.ok) setError(answer.error ?? "Couldn't sync. Try again.");
      else
        toast({
          message: answer.live
            ? "Synced. Your portfolio is up to date."
            : "The broker didn't send fresh holdings. Check its status below.",
        });
      await afterChange();
    } catch {
      setError("Couldn't reach Miradhana. Try again.");
    }
    setBusy(null);
  };

  const disconnect = async (connection: BrokerConnectionView) => {
    const label = brokerDefinition(connection.broker).label;
    if (
      !window.confirm(
        `Disconnect ${label} (${connection.via})? Its holdings leave your current portfolio; your history keeps them.`,
      )
    )
      return;
    setBusy(connection.id);
    setError(null);
    try {
      const response = await fetch(
        `/api/brokers?id=${encodeURIComponent(connection.id)}`,
        { method: "DELETE" },
      );
      const answer = (await response
        .json()
        .catch(() => ({}))) as Partial<BrokersAnswer> & { error?: string };
      if (!response.ok)
        setError(answer.error ?? "Couldn't disconnect. Try again.");
      else toast({ message: `${label} disconnected.` });
      await afterChange();
    } catch {
      setError("Couldn't reach Miradhana. Try again.");
    }
    setBusy(null);
  };

  if (!data) {
    return (
      <section
        id="brokers"
        className="panel settings-block"
        aria-labelledby="brokers-h"
        aria-busy={!failed}
      >
        <div className="panel-head">
          <h2 id="brokers-h">Your brokers</h2>
        </div>
        {failed ? (
          <p className="notice bad">
            Couldn&apos;t load your brokers. Refresh to try again.
          </p>
        ) : (
          <div className="broker-skeleton" aria-label="Loading your brokers">
            {[0, 1, 2].map((row) => (
              <div key={row} className="sk" />
            ))}
          </div>
        )}
      </section>
    );
  }

  const kiteMcpOn = Boolean(me?.dataSources.includes("kite-mcp"));
  const setupMissing = !data.ready.database || !data.ready.encryption;
  const syncable = data.connections.filter((connection) => connection.canSync);
  const holdingCount = data.connections.reduce(
    (sum, connection) => sum + connection.holdings,
    0,
  );
  const totalValue = data.connections.reduce(
    (sum, connection) => sum + connection.value,
    0,
  );
  const madeUp =
    data.demo ||
    data.connections.some((connection) => connection.status === "demo");
  const available = data.connectors.filter((connector) => connector.on);
  const switchedOff = data.connectors.filter((connector) => !connector.on);
  const offKeys = [
    ...new Set(switchedOff.map((connector) => connector.dataSource)),
  ];

  const connectorAction = (connector: Connector) => {
    if (connector.connected && connector.method !== "upload")
      return <span className="pill ok">Connected</span>;
    const blocked =
      connector.disabled ||
      (setupMissing && connector.method !== "upload") ||
      Boolean(data.needsMigration && connector.broker !== "zerodha");
    const label = brokerDefinition(connector.broker).label;
    if (connector.method === "upload") {
      return (
        <button
          type="button"
          className="btn sm"
          disabled={blocked}
          onClick={() => setUploading(connector.broker)}
        >
          {connector.broker === "cas"
            ? "Read a CAS statement"
            : `Upload ${label} holdings`}
        </button>
      );
    }
    const href =
      connector.id === "zerodha-app"
        ? "#kite"
        : signInHref(connector.broker, null, kiteMcpOn);
    if (blocked || !href) {
      return (
        <button type="button" className="btn sm primary" disabled>
          Connect {label}
        </button>
      );
    }
    return (
      <a className="btn sm primary" href={href}>
        {connector.id === "zerodha-app"
          ? "Enter your app keys"
          : `Connect ${label}`}
      </a>
    );
  };

  return (
    <>
      <section
        id="brokers"
        className="panel settings-block"
        aria-labelledby="brokers-h"
      >
        <div className="panel-head">
          <div className="broker-summary">
            <h2 id="brokers-h">Your brokers</h2>
            {data.connections.length > 0 && (
              <p className="small mute num">
                {data.connections.length}{" "}
                {data.connections.length === 1 ? "connection" : "connections"} ·{" "}
                {holdingCount} {holdingCount === 1 ? "holding" : "holdings"} ·{" "}
                {inr(totalValue)} today
              </p>
            )}
          </div>
          {syncable.length > 1 && (
            <button
              type="button"
              className="btn sm"
              disabled={busy !== null}
              onClick={() => sync()}
            >
              {busy === "all" ? "Syncing every broker…" : "Sync every broker"}
            </button>
          )}
        </div>
        {flash && (
          <p className={`notice ${flash.bad ? "bad" : "ok"}`} role="status">
            {flash.text}
          </p>
        )}
        {madeUp && (
          <p className="notice">
            These are made-up connections with made-up holdings, so they have
            nothing to sync or disconnect.{" "}
            {data.demo ? (
              "Run your own copy of Miradhana to connect your brokers."
            ) : (
              <>
                They come from the demo data source; take <code>demo</code> out
                of <code>MIRADHANA_DATA_SOURCES</code> to drop them.
              </>
            )}
          </p>
        )}
        {data.needsMigration && (
          <p className="notice bad">
            {me?.owner
              ? `Apply migration ${data.needsMigration} to your database to connect brokers other than Zerodha.`
              : "Connecting more brokers needs a database update. Ask the owner to apply the latest migration."}
          </p>
        )}

        {data.connections.length ? (
          <ul className="plug-list broker-list" aria-label="Connected brokers">
            {data.connections.map((connection) => {
              const again =
                connection.status === "expired" && !data.demo
                  ? signInHref(connection.broker, connection.id, kiteMcpOn)
                  : null;
              const fake = data.demo || connection.status === "demo";
              const canSync =
                connection.broker !== "manual" &&
                connection.status !== "uploaded";
              const facts = [
                connection.account,
                `${connection.holdings} ${connection.holdings === 1 ? "holding" : "holdings"}`,
                `${inr(connection.value)} today`,
                connection.lastSyncedAt
                  ? `synced ${when(connection.lastSyncedAt)}`
                  : "not synced yet",
              ].filter((fact): fact is string => Boolean(fact));
              return (
                <li key={connection.id}>
                  <div>
                    <span className="broker-meta">
                      <BrokerPills parts={[{ broker: connection.broker }]} />
                      <b>{connection.via}</b>
                      <span
                        className={`pill ${STATUS_TONE[connection.status]}`}
                      >
                        {STATUS_LABEL[connection.status]}
                      </span>
                    </span>
                    <span className="small mute num broker-facts">
                      {facts.map((fact, index) => (
                        <Fragment key={fact}>
                          {index > 0 && " · "}
                          <span>{fact}</span>
                        </Fragment>
                      ))}
                    </span>
                    {connection.detail && !fake && (
                      <span className="small mute">{connection.detail}</span>
                    )}
                  </div>
                  {!fake && (
                    <div className="row-actions">
                      {again && (
                        <a className="btn sm primary" href={again}>
                          Sign in again
                        </a>
                      )}
                      {canSync && (
                        <button
                          type="button"
                          className="btn sm"
                          disabled={!connection.canSync || busy !== null}
                          onClick={() => sync(connection.id)}
                        >
                          {busy === connection.id ? "Syncing…" : "Sync now"}
                        </button>
                      )}
                      {connection.status === "uploaded" &&
                        connection.broker !== "manual" && (
                          <button
                            type="button"
                            className="btn sm"
                            disabled={busy !== null}
                            onClick={() => setUploading(connection.broker)}
                          >
                            Upload again
                          </button>
                        )}
                      <button
                        type="button"
                        className="btn sm ghost danger"
                        disabled={!connection.canDisconnect || busy !== null}
                        onClick={() => disconnect(connection)}
                      >
                        {busy === connection.id
                          ? "Working…"
                          : connection.broker === "manual"
                            ? "Remove"
                            : "Disconnect"}
                      </button>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="mute" style={{ margin: 0 }}>
            Nothing connected yet. Add a broker below to bring its holdings in;
            connect several and Miradhana shows them as one portfolio.
          </p>
        )}
        {error && (
          <p className="field-error" role="alert">
            {error}
          </p>
        )}
        {uploading === "cas" && (
          <CasUpload
            demo={data.demo}
            onSaved={afterChange}
            onCancel={() => setUploading(null)}
          />
        )}
        {uploading && uploading !== "cas" && (
          <BrokerUpload
            broker={uploading}
            onSaved={afterChange}
            onCancel={() => setUploading(null)}
          />
        )}
      </section>

      <section className="panel settings-block" aria-labelledby="connectors-h">
        <div className="panel-head">
          <div className="broker-summary">
            <h2 id="connectors-h">Add a broker</h2>
            <p className="small mute">
              Read-only: Miradhana reads holdings and never places, changes or
              cancels orders. Sign-in tokens stay encrypted in your database.
            </p>
          </div>
        </div>
        {setupMissing && !data.demo && (
          <p className="notice">
            Signing in to a broker needs{" "}
            {[
              !data.ready.database && "a database",
              !data.ready.encryption &&
                "an encryption key (MIRADHANA_ENCRYPTION_KEY)",
            ]
              .filter(Boolean)
              .join(" and ")}{" "}
            on the server. <a href="/setup">Open the setup check</a>
          </p>
        )}
        {available.length > 0 && (
          <ul
            className="plug-list connector-list"
            aria-label="Connectors you can use"
          >
            {available.map((connector) => (
              <li key={connector.id}>
                <div>
                  <span className="broker-meta">
                    <BrokerPills parts={[{ broker: connector.broker }]} />
                    <b className="connector-name">{connector.label}</b>
                  </span>
                  <span className="small mute">
                    {connector.reads} · {METHOD_WORDS[connector.method]}
                  </span>
                </div>
                {connectorAction(connector)}
              </li>
            ))}
          </ul>
        )}
        {switchedOff.length > 0 && (
          <details className="connectors-off" open={available.length === 0}>
            <summary>
              {switchedOff.length} more{" "}
              {switchedOff.length === 1 ? "connector is" : "connectors are"} off
              on this install
            </summary>
            <p className="small mute">
              {data.demo ? "On your own copy, add" : "Add"}{" "}
              {offKeys.map((key, index) => (
                <span key={key}>
                  {index > 0 && (index === offKeys.length - 1 ? " and " : ", ")}
                  <code>{key}</code>
                </span>
              ))}{" "}
              to <code>MIRADHANA_DATA_SOURCES</code> to switch them on.
            </p>
            <ul
              className="plug-list connector-list off"
              aria-label="Connectors off on this install"
            >
              {switchedOff.map((connector) => (
                <li key={connector.id} className="off">
                  <div>
                    <span className="broker-meta">
                      <BrokerPills parts={[{ broker: connector.broker }]} />
                      <b className="connector-name">{connector.label}</b>
                    </span>
                    <span className="small mute">
                      {connector.reads} · {METHOD_WORDS[connector.method]}
                    </span>
                  </div>
                  <span className="pill">Off on this install</span>
                </li>
              ))}
            </ul>
          </details>
        )}
      </section>
    </>
  );
}
