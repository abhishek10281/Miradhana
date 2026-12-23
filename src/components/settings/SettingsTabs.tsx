"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useMe } from "@/lib/me";

const TABS = [
  { href: "/settings", label: "General", ownerOnly: false },
  { href: "/settings/brokers", label: "Brokers", ownerOnly: false },
  { href: "/settings/database", label: "Database", ownerOnly: true },
  { href: "/settings/account", label: "Account", ownerOnly: false },
] as const;

/** The tabs at the top of Settings: General (modules, alerts, data sources), Brokers (every broker connector), Database (owners only: where data is kept, encryption) and Account (people, your data, activity). Each is its own page. */
export function SettingsTabs() {
  const pathname = usePathname();
  const owner = useMe((state) => state.me?.owner);
  return (
    <nav className="page-tabs" aria-label="Settings">
      {TABS.filter((tab) => !tab.ownerOnly || owner || pathname === tab.href).map((tab) => {
        const current = pathname === tab.href;
        return (
          <Link key={tab.href} href={tab.href} aria-current={current ? "page" : undefined}>
            {tab.label}
          </Link>
        );
      })}
    </nav>
  );
}
