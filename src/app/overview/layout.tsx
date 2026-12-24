import type { Metadata } from "next";

export const metadata: Metadata = { title: "Overview" };

/** Sets the page title for Overview. */
export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
