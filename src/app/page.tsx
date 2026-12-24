import type { Metadata } from "next";
import { auth } from "@/auth";
import { LandingPage } from "@/components/landing/LandingPage";
import { accessMode, enabledDataSources } from "@/lib/config";
import { landingDoors } from "@/lib/landing";
import { safeReturnPath, signInProblem } from "@/lib/signIn";

// Which buttons it shows depends on the server's settings and on who is signed in, which a page built ahead of time can't know.
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: { absolute: "Miradhana: your money and your goals, in one place" },
  description: "A planning tool for mutual funds, SIPs, stocks, budget and tax in India. It works from your own records and never places orders. Not investment advice.",
};

/** The landing page (/), for everyone. A visitor signs in or opens the demo here; someone signed in gets a button into the app. */
export default async function Landing({ searchParams }: { searchParams: Promise<{ error?: string; callbackUrl?: string }> }) {
  const { error, callbackUrl } = await searchParams;
  const access = accessMode();
  const signedIn = access === "google" && Boolean((await auth())?.user);
  return <LandingPage doors={landingDoors(access, enabledDataSources(), signedIn)} next={safeReturnPath(callbackUrl)} problem={signInProblem(error)} />;
}
