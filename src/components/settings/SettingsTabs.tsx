"use client";

import { AppLink } from "@/components/AppLink";
import { useAppPath } from "@/lib/useAppPath";
import { useMe } from "@/lib/me";
import { PERSON_DATABASE_PATH } from "@/lib/personPages";

const TABS = [
  { href: "/settings", label: "General", shownTo: "everyone" },
  { href: "/settings/brokers", label: "Brokers", shownTo: "everyone" },
  { href: "/settings/database", label: "Database", shownTo: "owner" },
  { href: PERSON_DATABASE_PATH, label: "Database", shownTo: "ownDatabase" },
  { href: "/settings/account", label: "Account", shownTo: "everyone" },
] as const;

/** The tabs at the top of Settings: General (modules, alerts, data sources), Brokers (every broker connector), Database (for owners where data is kept and encryption, for invited people their own database) and Account (people, your data, activity). Each is its own page. */
export function SettingsTabs() {
  const pathname = useAppPath();
  const me = useMe((state) => state.me);
  return (
    <nav className="page-tabs" aria-label="Settings">
      {TABS.filter((tab) => tab.shownTo === "everyone" || me?.[tab.shownTo] || pathname === tab.href).map((tab) => {
        const current = pathname === tab.href;
        return (
          <AppLink key={tab.href} href={tab.href} aria-current={current ? "page" : undefined}>
            {tab.label}
          </AppLink>
        );
      })}
    </nav>
  );
}
