"use client";

import { DatabaseSection } from "@/components/settings/DatabaseSection";
import { SettingsPage } from "@/components/settings/SettingsPage";

/** Settings → Database, for invited people: connecting the database their own data is kept in. */
export default function PersonDatabaseSettings() {
  return (
    <SettingsPage sub="Your data is kept in a database of your own. Miradhana only reads and writes it for you.">
      <DatabaseSection personal />
    </SettingsPage>
  );
}
