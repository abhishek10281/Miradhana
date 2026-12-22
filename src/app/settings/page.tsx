"use client";

import { Suspense, useEffect, useState } from "react";
import { kiteAvailable, useMe } from "@/lib/me";
import { PageSkeleton } from "@/components/ui";
import { KiteConnect } from "@/components/KiteConnect";
import { KiteSyncToken } from "@/components/settings/KiteSyncToken";
import { AccountSection } from "@/components/platform/AccountSection";
import { ActivityLog } from "@/components/platform/ActivityLog";
import { AlertSettings } from "@/components/settings/AlertSettings";
import { ModuleSettings } from "@/components/settings/ModuleSettings";
import { DataSourceSettings } from "@/components/settings/DataSourceSettings";
import { HoldingsImport } from "@/components/settings/HoldingsImport";
import { BrokersSection } from "@/components/settings/BrokersSection";

interface Member {
  email: string;
  invited_by: string;
  invited_at: string;
  note: string | null;
}

function InviteSection() {
  const me = useMe((state) => state.me);
  const [data, setData] = useState<{ configured: boolean; owners: string[]; members: Member[] } | null>(null);
  const [email, setEmail] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const refresh = () =>
    fetch("/api/members", { cache: "no-store" })
      .then((response) => response.json())
      .then(setData)
      .catch(() => setErr("Couldn't load invites."));
  useEffect(() => {
    if (me?.owner && me.access === "google") refresh();
  }, [me?.owner, me?.access]);
  if (!me?.owner || me.access !== "google") return null;

  const invite = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setErr(null);
    const response = await fetch("/api/members", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email }) });
    const body = await response.json().catch(() => ({}));
    setBusy(false);
    if (!response.ok) return setErr(body.error ?? "Couldn't invite.");
    setEmail("");
    refresh();
  };
  const remove = async (memberEmail: string) => {
    setBusy(true);
    await fetch(`/api/members?email=${encodeURIComponent(memberEmail)}`, { method: "DELETE" });
    setBusy(false);
    refresh();
  };

  return (
    <section className="panel settings-block" aria-labelledby="inv-h">
      <div className="panel-head">
        <h2 id="inv-h">People</h2>
        <span className="small mute">Only these Google accounts can sign in</span>
      </div>
      {data && !data.configured ? (
        <p className="mute">Invites need the database. Until it&apos;s connected, only owners can sign in.</p>
      ) : (
        <>
          <form className="invite-form" onSubmit={invite}>
            <label className="field" style={{ flex: 1 }}>
              <span>Invite a Google account</span>
              <input type="email" value={email} onChange={(event) => setEmail(event.target.value)} placeholder="name@gmail.com" required />
            </label>
            <button className="btn primary" type="submit" disabled={busy}>
              Invite
            </button>
          </form>
          {err && <p className="field-error">{err}</p>}
          <p className="small mute" style={{ margin: "4px 0 12px" }}>
            Send them the link yourself. Each person sees only their own money, plans and budget, and plugs in their own data.
          </p>
          <ul className="people">
            {(data?.owners ?? []).map((owner) => (
              <li key={owner}>
                <span>{owner}</span>
                <span className="pill">Owner</span>
              </li>
            ))}
            {(data?.members ?? []).map((member) => (
              <li key={member.email}>
                <span>
                  {member.email}
                  <span className="small mute"> · invited {new Date(member.invited_at).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}</span>
                </span>
                <button className="btn ghost" type="button" disabled={busy} onClick={() => remove(member.email)}>
                  Remove
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}

/** Settings: modules, data sources, brokers (one portfolio from Zerodha, Groww, Angel One…), holdings import, Kite, alerts, people (invites, for owners), account (export, delete) and activity. */
export default function Settings() {
  const load = useMe((state) => state.load);
  const me = useMe((state) => state.me);
  useEffect(() => {
    load();
  }, [load]);
  return (
    <>
      <header className="pagehead">
        <div>
          <h1>Settings</h1>
          <p className="sub">Choose your modules and data sources, connect your brokers, choose your alerts, download or delete your data, and see recent activity.</p>
        </div>
      </header>
      <div style={{ display: "grid", gap: 16 }}>
        <ModuleSettings />
        <DataSourceSettings />
        <Suspense fallback={null}>
          <BrokersSection />
        </Suspense>
        {me?.dataSources.includes("manual") && <HoldingsImport />}
        {kiteAvailable(me) && (
          <>
            <Suspense fallback={<PageSkeleton />}>
              <KiteConnect />
            </Suspense>
            <KiteSyncToken />
          </>
        )}
        <AlertSettings />
        <InviteSection />
        <AccountSection />
        <ActivityLog />
      </div>
    </>
  );
}
