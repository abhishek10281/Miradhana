"use client";

import { useEffect, useState } from "react";
import { invitationLinks } from "@/lib/invitation";
import { useMe } from "@/lib/me";

interface Member {
  email: string;
  invited_by: string;
  invited_at: string;
  note: string | null;
}

/** Settings → Account → People: who may sign in, for owners of an install with Google sign-in. Renders nothing otherwise. */
export function InviteSection() {
  const me = useMe((state) => state.me);
  const [data, setData] = useState<{ configured: boolean; owners: string[]; members: Member[]; ownDatabases?: boolean } | null>(null);
  const [invited, setInvited] = useState<string | null>(null);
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
    setInvited(body.invited);
    setEmail("");
    refresh();
  };
  const remove = async (memberEmail: string) => {
    setBusy(true);
    setErr(null);
    const response = await fetch(`/api/members?email=${encodeURIComponent(memberEmail)}`, { method: "DELETE" }).catch(() => null);
    setBusy(false);
    if (!response?.ok) return setErr("Couldn't remove them. Try again.");
    if (memberEmail === invited) setInvited(null);
    refresh();
  };

  const linksFor = (memberEmail: string) => invitationLinks({ email: memberEmail, site: window.location.origin, ownDatabase: Boolean(data?.ownDatabases) });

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
            Each person sees only their own money, plans and budget{data?.ownDatabases ? ", kept in a database they connect themselves" : ""}.
          </p>
          {invited && (
            <div className="notice ok stack" role="status">
              <span>
                {invited} can sign in now. The invitation is written and ready for you to send.
              </span>
              <span className="row">
                <a className="btn sm primary" href={linksFor(invited).gmail} target="_blank" rel="noreferrer">
                  Open in Gmail
                </a>
                <a className="btn sm" href={linksFor(invited).mail}>
                  Other mail app
                </a>
              </span>
            </div>
          )}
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
                <span className="row">
                  <a className="btn ghost" href={linksFor(member.email).gmail} target="_blank" rel="noreferrer" aria-label={`Email an invitation to ${member.email}`}>
                    Email
                  </a>
                  <button className="btn ghost" type="button" disabled={busy} onClick={() => remove(member.email)}>
                    Remove
                  </button>
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
