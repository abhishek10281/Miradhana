"use client";

import { Suspense, useEffect } from "react";
import { kiteAvailable, useMe } from "@/lib/me";
import { PageSkeleton } from "@/components/ui";
import { KiteConnect } from "@/components/KiteConnect";
import { KiteSyncToken } from "@/components/settings/KiteSyncToken";
import { HoldingsImport } from "@/components/settings/HoldingsImport";
import { BrokersSection } from "@/components/settings/BrokersSection";
import { SettingsTabs } from "@/components/settings/SettingsTabs";

/** Settings → Brokers: one list of brokers with a Connect each, then your own Kite app's keys (when that source is on), the Kite sync token and manual holdings. */
export default function BrokersSettings() {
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
          <p className="sub">Connect every broker you use and see one portfolio. Miradhana only reads; it never places orders.</p>
        </div>
      </header>
      <SettingsTabs />
      <div style={{ display: "grid", gap: 16 }}>
        <Suspense fallback={null}>
          <BrokersSection />
        </Suspense>
        {me?.dataSources.includes("kite") && (
          <Suspense fallback={<PageSkeleton />}>
            <KiteConnect />
          </Suspense>
        )}
        {kiteAvailable(me) && <KiteSyncToken />}
        {me?.dataSources.includes("manual") && <HoldingsImport />}
      </div>
    </>
  );
}
