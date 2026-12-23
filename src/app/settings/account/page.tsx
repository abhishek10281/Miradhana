"use client";

import { AccountSection } from "@/components/platform/AccountSection";
import { ActivityLog } from "@/components/platform/ActivityLog";
import { InviteSection } from "@/components/settings/InviteSection";
import { SettingsPage } from "@/components/settings/SettingsPage";

/** Settings → Account: people (for owners), your data (download, delete) and recent activity. */
export default function AccountSettings() {
  return (
    <SettingsPage sub="Who can sign in, your data, and what happened lately.">
      <InviteSection />
      <AccountSection />
      <ActivityLog />
    </SettingsPage>
  );
}
