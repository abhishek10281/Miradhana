import type { Metadata } from "next";

export const metadata: Metadata = { title: "Sign in" };

/** Sets the page title for the sign-in page. */
export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
