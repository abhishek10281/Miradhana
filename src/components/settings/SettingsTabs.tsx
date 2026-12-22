"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const TABS = [
  { href: "/settings", label: "General" },
  { href: "/settings/brokers", label: "Brokers" },
] as const;

/** The tabs at the top of Settings: General (modules, data sources, alerts, people, account) and Brokers (every broker connector). */
export function SettingsTabs() {
  const pathname = usePathname();
  return (
    <nav className="settings-tabs chips" aria-label="Settings">
      {TABS.map((tab) => {
        const current = pathname === tab.href;
        return (
          <Link key={tab.href} href={tab.href} className={`chip${current ? " on" : ""}`} aria-current={current ? "page" : undefined}>
            {tab.label}
          </Link>
        );
      })}
    </nav>
  );
}
