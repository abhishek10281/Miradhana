"use client";

import { AppLink } from "@/components/AppLink";
import { useAppPath } from "@/lib/useAppPath";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { useMe } from "@/lib/me";
import { ThemeToggle } from "./Theme";

/**
 * The account button at the bottom of the menu. Opens a flyout with who you're
 * signed in as, Settings, the setup check (owners), the theme switch and, with Google sign-in,
 * Sign out.
 * `placement` "up" for the side menu, "inline" inside the phone's More sheet.
 */
export function AccountMenu({ signOut, placement = "up" }: { signOut?: ReactNode; placement?: "up" | "inline" }) {
  const me = useMe((state) => state.me);
  const path = useAppPath();
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const id = useId();
  const onSettings = path.startsWith("/settings");
  const onSetup = path.startsWith("/setup");

  useEffect(() => setOpen(false), [path]);
  useEffect(() => {
    if (!open) return;
    const away = (event: MouseEvent) => {
      if (box.current && !box.current.contains(event.target as Node)) setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => event.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", away);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", away);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  const name = me?.name ?? me?.email?.split("@")[0] ?? "Account";
  const initial = name.trim().charAt(0).toUpperCase() || "?";

  return (
    <div className={`acct ${placement}`} ref={box}>
      {open && (
        <div className="acct-pop" id={id} role="menu" aria-label="Account">
          <div className="acct-id">
            <b>{name}</b>
            {me?.email && <span className="small mute">{me.email}</span>}
          </div>
          <AppLink href="/settings" role="menuitem" className={`acct-item${onSettings ? " on" : ""}`} aria-current={onSettings ? "page" : undefined}>
            <svg viewBox="0 0 24 24" aria-hidden className="navicon">
              <circle cx="12" cy="12" r="3" />
              <path d="M12 3.5v2.2M12 18.3v2.2M3.5 12h2.2M18.3 12h2.2M6 6l1.6 1.6M16.4 16.4 18 18M6 18l1.6-1.6M16.4 7.6 18 6" />
            </svg>
            Settings
          </AppLink>
          {me?.owner && (
            <AppLink href="/setup" role="menuitem" className={`acct-item${onSetup ? " on" : ""}`} aria-current={onSetup ? "page" : undefined}>
              <svg viewBox="0 0 24 24" aria-hidden className="navicon">
                <path d="M5 12.5 9.5 17 19 7.5" />
              </svg>
              Setup check
            </AppLink>
          )}
          <div className="acct-theme">
            <span className="small mute">Theme</span>
            <ThemeToggle />
          </div>
          {/* Shown to an account whose invite was removed too (no profile loads for it), so it can leave. */}
          {me?.access !== "open" && me?.access !== "demo" && (
            <>
              <div className="acct-sep" />
              {signOut}
            </>
          )}
        </div>
      )}
      <button type="button" className={`acct-btn${open || onSettings || onSetup ? " on" : ""}`} aria-haspopup="menu" aria-expanded={open} aria-controls={open ? id : undefined} onClick={() => setOpen((previous) => !previous)}>
        <span className="acct-avatar" aria-hidden>
          {initial}
        </span>
        <span className="acct-name">{name}</span>
        <svg viewBox="0 0 24 24" aria-hidden className="acct-chev">
          <path d={open ? "M6 15l6-6 6 6" : "M6 9l6 6 6-6"} />
        </svg>
      </button>
    </div>
  );
}
