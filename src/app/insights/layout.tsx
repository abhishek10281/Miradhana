import type { Metadata } from "next";

export const metadata: Metadata = { title: "Insights" };

/** Sets the page title for Insights. */
export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
