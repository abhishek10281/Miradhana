"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const TABS = [
  { href: "/settings", label: "General" },
  { href: "/settings/brokers", label: "Brokers" },
  { href: "/settings/account", label: "Account" },
] as const;

/** The tabs at the top of Settings: General (modules, alerts, data sources), Brokers (every broker connector) and Account (people, your data, activity). Each is its own page. */
export function SettingsTabs() {
  const pathname = usePathname();
  return (
    <nav className="page-tabs" aria-label="Settings">
      {TABS.map((tab) => {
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
