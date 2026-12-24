import type { Metadata } from "next";
import { LandingPage } from "@/components/landing/LandingPage";
import { accessMode, enabledDataSources } from "@/lib/config";
import { landingDoors } from "@/lib/landing";
import { safeReturnPath, signInProblem } from "@/lib/signIn";

// Which buttons it shows comes from the server's settings, which a page built ahead of time can't know.
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: { absolute: "Miradhana: your money and your goals, in one place" },
  description: "A planning tool for mutual funds, SIPs, stocks, budget and tax in India. It works from your own records and never places orders. Not investment advice.",
};

/** The landing page (/welcome), where a visitor who isn't signed in starts and signs in. */
export default async function Welcome({ searchParams }: { searchParams: Promise<{ error?: string; callbackUrl?: string }> }) {
  const { error, callbackUrl } = await searchParams;
  return <LandingPage doors={landingDoors(accessMode(), enabledDataSources())} next={safeReturnPath(callbackUrl)} problem={signInProblem(error)} />;
}
