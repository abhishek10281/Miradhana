"use client";

import { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { BrokerSignInLink } from "@/components/brokers/BrokerSignInLink";
import { useToast } from "@/components/Toast";
import { kiteConnected, useMe } from "@/lib/me";
import { usePortfolioStore } from "@/lib/portfolio";
import { PageSkeleton } from "@/components/ui";

const KITE_MESSAGES: Record<string, { text: string; bad?: boolean }> = {
  connected: { text: "Kite connected. Your portfolio is loading fresh from Zerodha." },
  cancelled: { text: "Kite login was cancelled.", bad: true },
  "state-mismatch": { text: "That Kite login link had expired. Try again.", bad: true },
  "no-token": { text: "Kite didn't send a login token back. Try again.", bad: true },
  "no-keys": { text: "Save your Kite app's API key and secret first.", bad: true },
  "wrong-account": { text: "That Zerodha account isn't the one this Kite app was created with. Log in with the same Zerodha ID as your developer account.", bad: true },
  failed: { text: "Kite didn't accept the login. Try again.", bad: true },
  "setup-missing": { text: "Kite sign-in isn't set up on the server yet.", bad: true },
  "not-saved": { text: "Kite isn't connected: Miradhana's database refused to save the connection. An owner can open the setup check to see why.", bad: true },
  "mcp-unavailable": { text: "Kite's sign-in service didn't respond. Try again in a minute.", bad: true },
};

const when = (iso: string) => new Date(iso).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

/** How the last Kite sign-in went, on the page it returned to. Shown once, under the page title; nothing otherwise. */
export function KiteSignInResult() {
  const flash = KITE_MESSAGES[useSearchParams().get("kite") ?? ""];
  if (!flash) return null;
  return (
    <p className={`notice ${flash.bad ? "bad" : "ok"} kite-flash`} role="status">
      {flash.text}
    </p>
  );
}

/** The Kite widget on Settings → Brokers: sign in, sync and manage the connection. */
export function KiteConnect() {
  const { me, load } = useMe();
  const params = useSearchParams();
  const flash = KITE_MESSAGES[params.get("kite") ?? ""];
  const [apiKey, setApiKey] = useState("");
  const [apiSecret, setApiSecret] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [showApp, setShowApp] = useState(false);
  const toast = useToast();
  const refreshing = usePortfolioStore((state) => state.refreshing);

  useEffect(() => {
    if (params.get("kite") === "connected") usePortfolioStore.getState().load();
  }, [params]);

  if (!me) return <PageSkeleton />;
  const kite = me.kite;
  const kiteMcp = me.kiteMcp;
  const connected = kiteConnected(me);
  const setupMissing = !me.setup.database || !me.setup.encryption;
  const here = typeof window !== "undefined" ? window.location.pathname : "/settings";
  const quickHref = `/api/kite-mcp/login?next=${encodeURIComponent(here)}`;
  const appHref = `/api/kite/login?next=${encodeURIComponent(here)}`;
  const everUsed = kite.hasKeys || kiteMcp.used;

  const refetch = async () => {
    await usePortfolioStore.getState().load();
    const data = usePortfolioStore.getState().data;
    await load();
    toast({ message: data?.source === "live" ? "Updated from Kite" : "Kite didn't return fresh numbers. Try logging in again." });
  };

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setErr(null);
    const response = await fetch("/api/kite/keys", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ apiKey, apiSecret }) });
    const body = await response.json().catch(() => ({}));
    setBusy(false);
    if (!response.ok) return setErr(body.error ?? "Couldn't save the keys.");
    setApiKey("");
    setApiSecret("");
    await load();
  };
  const post = async (url: string, method = "POST") => {
    setBusy(true);
    await fetch(url, { method });
    setBusy(false);
    await load();
    usePortfolioStore.getState().load();
  };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(kite.redirectUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {}
  };

  const pill = connected ? ["ok", "Connected"] : everUsed ? ["warn", "Log in needed"] : ["", "Not connected"];

  return (
    <section id="kite" className="panel settings-block kite-widget" aria-labelledby="kite-h">
      <div className="panel-head">
        <h2 id="kite-h">Kite (Zerodha)</h2>
        <span className={`pill ${pill[0]}`}>{pill[1]}</span>
      </div>
      {flash && (
        <p className={`notice ${flash.bad ? "bad" : "ok"}`} role="status">
          {flash.text}
        </p>
      )}
      {setupMissing ? (
        <p className="mute">
          Kite sign-in isn&apos;t available yet.{" "}
          {me.owner
            ? `Set ${[!me.setup.database && "a database", !me.setup.encryption && "MIRADHANA_ENCRYPTION_KEY (or an AUTH_SECRET of at least 32 characters)"].filter(Boolean).join(" and ")} in .env.local or your host's environment variables, then restart.`
            : "Ask the owner to finish setting up Miradhana."}
        </p>
      ) : (
        <>
          <div className="kite-route first">
            <div className="kite-route-head">
              <h3>Quick connect</h3>
              <span className="small mute">No API keys · funds and stocks</span>
            </div>
            <p className="mute" style={{ maxWidth: "70ch" }}>
              Sign in on Zerodha&apos;s own Kite page and Miradhana reads your holdings through Kite&apos;s official MCP service. Read-only: Miradhana never places orders. Kite ends every session at 6 AM, so you sign in once a day.
            </p>
            {kiteMcp.used && (
              <dl className="kv">
                <div>
                  <dt>Zerodha account</dt>
                  <dd>{kiteMcp.kiteUserId ? `${kiteMcp.kiteUserName ?? ""} (${kiteMcp.kiteUserId})` : "Signed in"}</dd>
                </div>
                <div>
                  <dt>Session</dt>
                  <dd>{kiteMcp.connected && kiteMcp.expiresAt ? `Active until ${when(kiteMcp.expiresAt)}` : "Ended. Sign in again for today's numbers."}</dd>
                </div>
                <div>
                  <dt>Last change saved</dt>
                  <dd>{kiteMcp.lastSyncAt ? when(kiteMcp.lastSyncAt) : "Never"}</dd>
                </div>
              </dl>
            )}
            <div className="row-actions">
              <BrokerSignInLink className={`btn ${kite.hasKeys ? "" : "primary"}`} href={quickHref}>
                {kiteMcp.connected ? "Sign in again" : kiteMcp.used ? "Log in with Kite" : "Connect with Kite"}
              </BrokerSignInLink>
              {connected && (
                <button className="btn" type="button" disabled={refreshing} onClick={refetch}>
                  {refreshing ? "Refetching…" : "Refetch from Kite"}
                </button>
              )}
              {kiteMcp.connected && (
                <button className="btn" type="button" disabled={busy} onClick={() => post("/api/kite-mcp/logout")}>
                  End today&apos;s session
                </button>
              )}
              {kiteMcp.used && (
                <button className="btn ghost" type="button" disabled={busy} onClick={() => post("/api/kite-mcp/logout", "DELETE")}>
                  Disconnect
                </button>
              )}
            </div>
            {kiteMcp.connected && !kite.connected && <p className="small mute">SIPs aren&apos;t available through quick connect. Miradhana shows the SIPs from your last full sync; add your own Kite app below for live SIPs.</p>}
          </div>

          <div className="kite-route">
            <div className="kite-route-head">
              <h3>Your own Kite app</h3>
              <span className="small mute">Optional · adds live SIPs</span>
            </div>
            {!kite.hasKeys ? (
              !showApp ? (
                <>
                  <p className="mute" style={{ maxWidth: "70ch" }}>
                    A free Personal app on Kite Connect also gives Miradhana your running SIPs. It takes about five minutes to set up.
                  </p>
                  <div className="row-actions">
                    <button className="btn ghost" type="button" onClick={() => setShowApp(true)}>
                      Set up my own Kite app
                    </button>
                  </div>
                </>
              ) : (
                <>
                  <ol className="steps">
                    <li>
                      Go to <a href="https://developers.kite.trade/signup" target="_blank" rel="noreferrer">developers.kite.trade</a>, sign in with your Zerodha ID and create a <b>Personal</b> app (free).
                    </li>
                    <li>
                      Set its <b>Redirect URL</b> to:
                      <span className="copyrow">
                        <code>{kite.redirectUrl}</code>
                        <button type="button" className="btn ghost" onClick={copy}>
                          {copied ? "Copied" : "Copy"}
                        </button>
                      </span>
                    </li>
                    <li>Paste the app&apos;s API key and API secret below. The secret is encrypted before it&apos;s stored.</li>
                    <li>Then press Log in with Kite. Miradhana uses your app first whenever it&apos;s logged in.</li>
                  </ol>
                  <form className="kite-form" onSubmit={save}>
                    <label className="field">
                      <span>API key</span>
                      <input value={apiKey} onChange={(event) => setApiKey(event.target.value)} autoComplete="off" spellCheck={false} required />
                    </label>
                    <label className="field">
                      <span>API secret</span>
                      <input type="password" value={apiSecret} onChange={(event) => setApiSecret(event.target.value)} autoComplete="off" spellCheck={false} required />
                    </label>
                    {err && <p className="field-error">{err}</p>}
                    <button className="btn primary" type="submit" disabled={busy}>
                      {busy ? "Saving…" : "Save keys"}
                    </button>
                  </form>
                </>
              )
            ) : (
              <>
                <dl className="kv">
                  <div>
                    <dt>Kite app</dt>
                    <dd>
                      <code>{kite.apiKey}</code>
                    </dd>
                  </div>
                  <div>
                    <dt>Zerodha account</dt>
                    <dd>{kite.kiteUserId ? `${kite.kiteUserName ?? ""} (${kite.kiteUserId})` : "Not logged in yet"}</dd>
                  </div>
                  <div>
                    <dt>Session</dt>
                    <dd>{kite.connected && kite.expiresAt ? `Active until ${when(kite.expiresAt)}` : "Ended. Kite resets sessions at 6 AM every day."}</dd>
                  </div>
                  <div>
                    <dt>Last change saved</dt>
                    <dd>{kite.lastSyncAt ? when(kite.lastSyncAt) : "Never"}</dd>
                  </div>
                </dl>
                <div className="row-actions">
                  <BrokerSignInLink className="btn primary" href={appHref}>
                    {kite.connected ? "Log in with Kite again" : "Log in with Kite"}
                  </BrokerSignInLink>
                  {kite.connected && (
                    <button className="btn" type="button" disabled={busy} onClick={() => post("/api/kite/logout")}>
                      End today&apos;s session
                    </button>
                  )}
                  <button className="btn ghost" type="button" disabled={busy} onClick={() => post("/api/kite/keys", "DELETE")}>
                    Remove Kite app
                  </button>
                </div>
                <p className="small mute">Redirect URL for your Kite app: <code>{kite.redirectUrl}</code></p>
              </>
            )}
          </div>
        </>
      )}
    </section>
  );
}
