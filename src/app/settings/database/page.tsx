"use client";

import { DatabaseSection } from "@/components/settings/DatabaseSection";
import { EncryptionSection } from "@/components/settings/EncryptionSection";
import { SettingsPage } from "@/components/settings/SettingsPage";

/** Settings → Database, for owners: the database in use, connecting your own by connection string, and how saved secrets are encrypted. */
export default function DatabaseSettings() {
  return (
    <SettingsPage sub="Where your data is kept, and how your broker and database secrets are protected.">
      <DatabaseSection />
      <EncryptionSection />
    </SettingsPage>
  );
}
