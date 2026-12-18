import type { Metadata } from "next";
export const metadata: Metadata = { title: "Settings" };
/** Sets the page title for Settings. */
export default function SettingsLayout({ children }: { children: React.ReactNode }) {
  return children;
}
