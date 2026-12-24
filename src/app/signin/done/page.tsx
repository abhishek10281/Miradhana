import type { Metadata } from "next";
import { auth } from "@/auth";
import { SignInDone } from "@/components/landing/SignInDone";

export const metadata: Metadata = { title: "Sign in" };

/** Where Google's sign-in ends (/signin/done), signed in or not. Nobody stays here: it closes the pop-up or moves on. */
export default async function Done({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  const session = await auth();
  return <SignInDone error={error ?? (session?.user ? null : "Unfinished")} />;
}
