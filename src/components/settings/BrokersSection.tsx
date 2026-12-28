"use client";

import { Fragment, useCallback, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import {
  brokerDefinition,
  brokerRows,
  isBrokerId,
  signInPath,
  STATUS_LABEL,
  type BrokerConnectionView,
  type BrokerId,
  type BrokerRow,
  type ConnectionStatus,
  type Connector,
} from "@/lib/brokers";
import { inr } from "@/lib/format";
import { useMe } from "@/lib/me";
import { usePortfolioStore } from "@/lib/portfolio";
import { BrokerLogo } from "@/components/brokers/BrokerLogo";
import { BrokerSignInLink } from "@/components/brokers/BrokerSignInLink";
import { useToast } from "@/components/Toast";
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

/** A sign-in's outcome, as the page shows it once it is back. */
interface SignInMessage {
  text: (label: string) => string;
  bad?: boolean;
}

/** What a broker sign-in came back with (`?broker=<code>&which=<broker>`). */
const SIGN_IN_MESSAGES: Record<string, SignInMessage> = {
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
  "not-saved": {
    text: (label) =>
      `${label} isn't connected: Miradhana's database refused to save the connection. An owner can open the setup check to see why.`,
    bad: true,
  },
  "not-approved": {
    text: (label) =>
      `${label} only accepts apps at addresses it has approved, and this Miradhana address isn't one yet, so trying again won't help. Until it is, import a CAS statement for your funds and add your stocks as a CSV in Your holdings. Both are further down this page.`,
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

/** Kite quick connect's answers (`?kite=<code>`), the same messages under Kite's own codes. */
const KITE_CODES: Record<string, string> = {
  connected: "connected",
  cancelled: "cancelled",
  "state-mismatch": "state-mismatch",
  "no-token": "failed",
  failed: "failed",
  "not-saved": "not-saved",
  "mcp-unavailable": "unavailable",
  "setup-missing": "setup-missing",
};

const STATUS_TONE: Record<ConnectionStatus, string> = {
  connected: "ok",
  uploaded: "ok",
  expired: "warn",
  "no-holdings-tool": "warn",
  error: "bad",
  demo: "",
};

const RUN_YOUR_OWN =
  "https://github.com/abhishek10281/Miradhana#quick-start-zero-config";

const when = (iso: string) =>
  new Date(iso).toLocaleString("en-IN", {
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
  });

/** The row's name: the broker, or "CAS statement" for the statement row. */
const rowName = (row: BrokerRow) =>
  row.broker === "cas" ? row.connector.label : brokerDefinition(row.broker).label;

/** One line under the row's name: what it reads and how it connects. */
function readsLine(row: BrokerRow) {
  const how =
    row.connector.id === "cas"
      ? "read in your browser"
      : row.connector.method === "upload"
        ? "upload the file it gives you"
        : row.connector.method === "api-key"
          ? "your own Kite app keys"
          : `sign in on ${brokerDefinition(row.broker).label}'s page`;
  return `${row.connector.reads} · ${how}`;
}

/**
 * Settings → Brokers in one list, distilled: a row per broker (Zerodha, Groww,
 * Angel One, then the CAS statement), each with one Connect. Connect opens the
 * broker's own sign-in in a pop-up, the Kite keys form or an upload; where it can't work
 * on this install it opens a note saying exactly why and what switches it on.
 * A broker's connections sit under its row with their status, holdings, last
 * sync and their own Sync, Upload again and Disconnect. Every connection is
 * read-only. The demo's made-up connections carry a Demo pill and no buttons,
 * and don't stop Connect.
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
  const [explaining, setExplaining] = useState<BrokerId | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Kite quick connect reports as `?kite=`; the Kite app panel shows those itself when it's on the page.
  const kiteCode = me?.dataSources.includes("kite")
    ? null
    : KITE_CODES[params.get("kite") ?? ""];
  const which = kiteCode ? "zerodha" : params.get("which");
  const signIn = SIGN_IN_MESSAGES[kiteCode ?? params.get("broker") ?? ""];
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
    if (params.get("broker") === "connected" || kiteCode === "connected")
      reloadPortfolio();
    if (params.get("broker") || kiteCode)
      document.getElementById("brokers")?.scrollIntoView({ block: "start" });
  }, [params, kiteCode, reloadPortfolio]);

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
          <h2 id="brokers-h">Brokers</h2>
        </div>
        {failed ? (
          <p className="notice bad">
            Couldn&apos;t load your brokers. Refresh to try again.
          </p>
        ) : (
          <div className="broker-skeleton" aria-label="Loading your brokers">
            {[0, 1, 2, 3].map((row) => (
              <div key={row} className="sk" />
            ))}
          </div>
        )}
      </section>
    );
  }

  const rows = brokerRows(data.connectors, {
    demo: data.demo,
    database: data.ready.database,
    encryption: data.ready.encryption,
    needsMigration: Boolean(data.needsMigration),
  });
  const manual = data.connections.filter(
    (connection) => connection.broker === "manual",
  );
  const syncable = data.connections.filter((connection) => connection.canSync);
  const holdingCount = data.connections.reduce(
    (sum, connection) => sum + connection.holdings,
    0,
  );
  const totalValue = data.connections.reduce(
    (sum, connection) => sum + connection.value,
    0,
  );

  /** Why Connect can't work here, in the note it opens. */
  const blockedNote = (row: BrokerRow) => {
    if (row.connect.kind !== "blocked") return null;
    const label = rowName(row);
    const verb =
      row.connector.method === "upload" ? "save holdings from" : "sign in to";
    switch (row.connect.reason) {
      case "public-demo":
        return (
          <>
            This public demo is shared by everyone, so it can&apos;t {verb}{" "}
            {label}. On your own copy of Miradhana it connects in a click.{" "}
            <a href={RUN_YOUR_OWN} rel="noopener noreferrer">
              Run your own
            </a>
          </>
        );
      case "switched-off":
        return (
          <>
            {label} is switched off on this install. Add{" "}
            <code>{row.connect.dataSource}</code> to{" "}
            <code>MIRADHANA_DATA_SOURCES</code> on the server, or leave that
            setting out: the defaults include it.
          </>
        );
      case "needs-setup":
        return (
          <>
            Signing in to {label} needs{" "}
            {[
              !data.ready.database && "a database",
              !data.ready.encryption &&
                "an encryption key (MIRADHANA_ENCRYPTION_KEY)",
            ]
              .filter(Boolean)
              .join(" and ")}{" "}
            on the server, to keep its sign-in encrypted.{" "}
            <a href="/setup">Open the setup check</a>
          </>
        );
      case "needs-migration":
        return me?.owner
          ? `Apply migration ${data.needsMigration} to your database, then connect ${label}.`
          : `Connecting ${label} needs a database update. Ask the owner to apply the latest migration.`;
    }
  };

  /** The row's one action while it has no real connection: Connect (Import for the CAS). */
  const connectButton = (row: BrokerRow) => {
    const label = rowName(row);
    const text = row.broker === "cas" ? "Import" : "Connect";
    const name = `${text} ${label}`;
    switch (row.connect.kind) {
      case "sign-in":
        return (
          <BrokerSignInLink className="btn sm primary" href={row.connect.href} aria-label={name}>
            {text}
          </BrokerSignInLink>
        );
      case "keys":
        return (
          <a className="btn sm primary" href="#kite" aria-label={name}>
            {text}
          </a>
        );
      case "upload":
        return (
          <button
            type="button"
            className="btn sm primary"
            aria-label={name}
            aria-expanded={uploading === row.broker}
            onClick={() =>
              setUploading(uploading === row.broker ? null : row.broker)
            }
          >
            {text}
          </button>
        );
      case "blocked":
        return (
          <button
            type="button"
            className="btn sm primary"
            aria-label={name}
            aria-expanded={explaining === row.broker}
            aria-controls={`connect-note-${row.broker}`}
            onClick={() =>
              setExplaining(explaining === row.broker ? null : row.broker)
            }
          >
            {text}
          </button>
        );
    }
  };

  /** One connection under its broker: status, facts, and its own buttons unless it's made up. */
  const connectionLine = (connection: BrokerConnectionView) => {
    const fake = data.demo || connection.status === "demo";
    const again =
      connection.status === "expired" && !fake
        ? connection.id === "zerodha-app"
          ? "#kite"
          : signInPath(connection)
        : null;
    const canSync =
      connection.broker !== "manual" && connection.status !== "uploaded";
    const facts = [
      connection.via,
      connection.account,
      `${connection.holdings} ${connection.holdings === 1 ? "holding" : "holdings"}`,
      `${inr(connection.value)} today`,
      connection.lastSyncedAt
        ? `synced ${when(connection.lastSyncedAt)}`
        : "not synced yet",
    ].filter((fact): fact is string => Boolean(fact));
    return (
      <div key={connection.id} className="broker-connection">
        <div>
          <span className="small mute num broker-facts">
            <span className={`pill ${STATUS_TONE[connection.status]}`}>
              {STATUS_LABEL[connection.status]}
            </span>{" "}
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
            {again &&
              (again === "#kite" ? (
                <a className="btn sm primary" href={again}>
                  Sign in again
                </a>
              ) : (
                <BrokerSignInLink className="btn sm primary" href={again}>
                  Sign in again
                </BrokerSignInLink>
              ))}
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
      </div>
    );
  };

  return (
    <section
      id="brokers"
      className="panel settings-block"
      aria-labelledby="brokers-h"
    >
      <div className="panel-head">
        <div className="broker-summary">
          <h2 id="brokers-h">Brokers</h2>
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

      <ul className="plug-list broker-rows" aria-label="Brokers">
        {rows.map((row) => {
          const label = rowName(row);
          const connections = data.connections.filter(
            (connection) => connection.broker === row.broker,
          );
          return (
            <li key={row.broker} className={`broker-${row.broker}`}>
              <div className="broker-row-head">
                <BrokerLogo broker={row.broker} />
                <div>
                  <b className="broker-name">{label}</b>
                  <span className="small mute">{readsLine(row)}</span>
                </div>
                {!row.connected && connectButton(row)}
              </div>
              {connections.map(connectionLine)}
              {row.alternative && !row.connected && (
                <a className="small broker-alternative" href="#kite">
                  Or use your own Kite app, which adds your SIPs
                </a>
              )}
              {explaining === row.broker && (
                <p
                  id={`connect-note-${row.broker}`}
                  className="notice"
                  role="status"
                >
                  {blockedNote(row)}
                </p>
              )}
              {uploading === row.broker &&
                (row.broker === "cas" ? (
                  <CasUpload
                    demo={data.demo}
                    onSaved={afterChange}
                    onCancel={() => setUploading(null)}
                  />
                ) : (
                  <BrokerUpload
                    broker={row.broker}
                    onSaved={afterChange}
                    onCancel={() => setUploading(null)}
                  />
                ))}
            </li>
          );
        })}
        {manual.length > 0 && (
          <li className="broker-manual">
            <div className="broker-row-head">
              <BrokerLogo broker="manual" />
              <div>
                <b className="broker-name">Your holdings</b>
                <span className="small mute">
                  Typed in or imported as CSV below
                </span>
              </div>
            </div>
            {manual.map(connectionLine)}
          </li>
        )}
      </ul>
      {error && (
        <p className="field-error" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}
