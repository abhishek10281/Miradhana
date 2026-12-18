import type { Metadata } from "next";

export const metadata: Metadata = { title: "Budget" };

/** Sets the page title for Budget. */
export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
