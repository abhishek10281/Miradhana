"use client";

import { Suspense } from "react";
import { kiteAvailable, useMe } from "@/lib/me";
import { PageSkeleton } from "@/components/ui";
import { KiteConnect } from "@/components/KiteConnect";
import { KiteSyncToken } from "@/components/settings/KiteSyncToken";
import { HoldingsImport } from "@/components/settings/HoldingsImport";
import { BrokersSection } from "@/components/settings/BrokersSection";
import { SettingsPage } from "@/components/settings/SettingsPage";

/** Settings → Brokers: one list of brokers with a Connect each, then your own Kite app's keys (when that source is on), the Kite sync token and manual holdings. */
export default function BrokersSettings() {
  const me = useMe((state) => state.me);
  return (
    <SettingsPage sub="Connect every broker you use and see one portfolio. Miradhana only reads; it never places orders.">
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
    </SettingsPage>
  );
}
