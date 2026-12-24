"use client";

import { LANDING_PATH } from "@/lib/landing";
import { useMe } from "@/lib/me";

/** The line on top of every page of `/demo`: the numbers are made up, nothing is saved, and where to sign in. Renders nothing anywhere else. */
export function DemoBar() {
  const me = useMe((state) => state.me);
  if (me?.access !== "demo") return null;
  return (
    <div className="demobar" role="note">
      <span>
        <b>Demo.</b> Every number here is made up, and changes aren&apos;t saved.
      </span>
      {/* A full page load, so nothing the demo loaded is kept. */}
      <a href={LANDING_PATH}>Sign in</a>
    </div>
  );
}
