"use client";

import { AlertSettings } from "@/components/settings/AlertSettings";
import { DataSourceSettings } from "@/components/settings/DataSourceSettings";
import { ModuleSettings } from "@/components/settings/ModuleSettings";
import { SettingsPage } from "@/components/settings/SettingsPage";

/** Settings → General: modules, alerts and data sources. */
export default function Settings() {
  return (
    <SettingsPage sub="What Miradhana shows you and when it alerts you.">
      <ModuleSettings />
      <AlertSettings />
      <DataSourceSettings />
    </SettingsPage>
  );
}
