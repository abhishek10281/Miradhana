"use client";

import { HOME_PATH } from "@/lib/appPath";
import { fmtDate } from "@/lib/format";
import { usePortfolio, usePortfolioStore } from "@/lib/portfolio";
import { useToast } from "@/components/Toast";
import { AppLink } from "@/components/AppLink";
import { Suspense } from "react";
import { BrokerSignInLink } from "@/components/brokers/BrokerSignInLink";
import { KiteSignInResult } from "@/components/KiteConnect";
import { kiteLoginHref, useMe } from "@/lib/me";
import { brokerNames } from "@/lib/brokers";
import { PERSON_DATABASE_PATH } from "@/lib/personPages";

const time = (iso: string) => new Date(iso).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" });

/** One line saying where the numbers come from, with a refresh button, and how a Kite sign-in just went. The only place a page mentions the connection. */
export function DataStatus() {
  const portfolio = usePortfolio();
  const { refreshing, load, error } = usePortfolioStore();
  const toast = useToast();
  const me = useMe((state) => state.me);
  const here = typeof window !== "undefined" ? window.location.pathname : HOME_PATH;
  const refetch = async () => {
    await load();
    const portfolioState = usePortfolioStore.getState();
    if (portfolioState.error) return;
    const data = portfolioState.data;
    toast({ message: data?.source === "live" ? `Updated from ${brokerNames(data.liveBrokers ?? []) || "your brokers"} at ${time(data.asOf!)}` : data?.kite === "expired" ? "Kite session ended. Log in with Kite for fresh numbers." : data?.kite === "unavailable" ? "Refreshed from your saved data." : "Refreshed. Connect Kite for live numbers." });
  };
  if (portfolio.failed) {
    return (
      <p className="data-status small warn" role="status">
        <i aria-hidden />
        <span>Your portfolio isn&apos;t loaded.</span>
        <button type="button" className="btn refetch" onClick={() => load()} disabled={refreshing}>
          {refreshing ? "Trying…" : "Try again"}
        </button>
      </p>
    );
  }
  if (!portfolio.ready) return <p className="data-status mute small">Loading your portfolio…</p>;

  const canSignIn = Boolean(me?.setup.database && me.setup.encryption);
  let text: React.ReactNode;
  let tone = "";
  if (me?.access === "demo") {
    text = <>Made-up portfolio{portfolio.asOf ? ` as of ${fmtDate(portfolio.asOf, false)}` : ""}.</>;
  } else if (portfolio.source === "live") {
    text = <>Live from {brokerNames(portfolio.liveBrokers) || "your brokers"} · updated {time(portfolio.asOf!)}</>;
    tone = "live";
  } else if (portfolio.kite === "expired") {
    text = (
      <>
        Kite session ended (they reset daily at 6 AM).{" "}
        {portfolio.asOf && <>Showing {fmtDate(portfolio.asOf, false)}. </>}
        <BrokerSignInLink href={kiteLoginHref(me, here)}>Log in with Kite</BrokerSignInLink>
      </>
    );
    tone = "warn";
  } else if (portfolio.kite === "error") {
    text = <>Kite didn&apos;t respond{portfolio.asOf ? `, showing ${fmtDate(portfolio.asOf, false)}` : ""}.</>;
    tone = "warn";
  } else if (portfolio.kite === "no-keys") {
    text = (
      <>
        {portfolio.asOf ? `Saved snapshot from ${fmtDate(portfolio.asOf, false)}. ` : ""}
        {canSignIn ? <BrokerSignInLink href={kiteLoginHref(me, here)}>Connect Kite</BrokerSignInLink> : <AppLink href="/settings/brokers">Connect a broker</AppLink>} for live numbers.
      </>
    );
  } else {
    text = portfolio.asOf ? <>Saved snapshot from {fmtDate(portfolio.asOf, false)}.</> : <>No holdings yet.</>;
  }

  return (
    <>
      <p className={`data-status small ${tone}`} role="status">
        <i aria-hidden />
        <span>{text}</span>
        {error && <span className="field-error"> {error}</span>}
        <button type="button" className="btn refetch" onClick={refetch} disabled={refreshing} aria-label="Refetch portfolio from your brokers">
          <svg viewBox="0 0 24 24" aria-hidden className={refreshing ? "spin" : ""}>
            <path d="M20 12a8 8 0 1 1-2.34-5.66" />
            <path d="M20 4v5h-5" />
          </svg>
          {refreshing ? "Refetching…" : portfolio.source === "live" ? `Refetch from ${portfolio.liveBrokers.length === 1 ? brokerNames(portfolio.liveBrokers) : "brokers"}` : "Refetch"}
        </button>
      </p>
      <Suspense fallback={null}>
        <KiteSignInResult />
      </Suspense>
    </>
  );
}

/** Shown in place of money panels when the portfolio couldn't be loaded, so nobody takes a failure for having no money. Try again is in the status line above; a person with their own database also gets a way to check it. */
export function PortfolioFailed() {
  const error = usePortfolioStore((state) => state.error);
  const ownDatabase = useMe((state) => state.me?.ownDatabase);
  return (
    <section className="panel empty-portfolio" aria-labelledby="failed-pf-h">
      <h2 id="failed-pf-h">Your portfolio couldn&apos;t be loaded</h2>
      <p className="mute">{error ?? "Miradhana couldn't be reached. Try again in a moment."}</p>
      {ownDatabase && (
        <AppLink href={PERSON_DATABASE_PATH} className="btn primary">
          Check your database
        </AppLink>
      )}
    </section>
  );
}

/** Shown in place of money panels until the person has any holdings: where holdings can come from on this install. */
export function EmptyPortfolio() {
  const portfolio = usePortfolio();
  const me = useMe((state) => state.me);
  if (portfolio.failed) return <PortfolioFailed />;
  if (!portfolio.ready) return <div className="panel"><p className="mute">Loading your portfolio…</p></div>;
  const sources = me?.dataSources ?? [];
  const kite = sources.includes("kite") || sources.includes("kite-mcp");
  return (
    <section className="panel empty-portfolio" aria-labelledby="empty-pf-h">
      <h2 id="empty-pf-h">Your money shows up here once you add your holdings</h2>
      <p className="mute">
        Miradhana projects your mutual funds, SIPs and stocks forward from what you&apos;ve put in. Plug in a data source to start:
        {sources.includes("manual") && " paste or upload your holdings as CSV,"}
        {kite && " connect Kite (read-only, it never places orders),"}
        {sources.some((source) => source !== "kite-mcp" && source.endsWith("-mcp")) && " connect another broker (read-only too),"} or switch on demo data to look around.
      </p>
      <AppLink href="/settings#data-sources" className="btn primary">
        Open data sources
      </AppLink>
    </section>
  );
}
