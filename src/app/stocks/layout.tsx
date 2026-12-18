import type { Metadata } from "next";

export const metadata: Metadata = { title: "Stocks" };

/** Sets the page title for Stocks. */
export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
