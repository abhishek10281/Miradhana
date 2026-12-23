"use client";

import { useEffect, type ReactNode } from "react";
import { useMe } from "@/lib/me";
import { SettingsTabs } from "./SettingsTabs";

/** A Settings page: the heading, one line on what this tab is for, the tabs and the tab's panels. */
export function SettingsPage({ sub, children }: { sub: string; children: ReactNode }) {
  const load = useMe((state) => state.load);
  useEffect(() => {
    load();
  }, [load]);
  return (
    <>
      <header className="pagehead">
        <div>
          <h1>Settings</h1>
          <p className="sub">{sub}</p>
        </div>
      </header>
      <SettingsTabs />
      <div className="grid">{children}</div>
    </>
  );
}
