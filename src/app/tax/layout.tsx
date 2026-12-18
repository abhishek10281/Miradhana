import type { Metadata } from "next";

export const metadata: Metadata = { title: "Tax" };

/** Sets the page title for Tax. */
export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
