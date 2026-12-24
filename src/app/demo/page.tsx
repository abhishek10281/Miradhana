import type { Metadata } from "next";
import { signOut } from "@/auth";
import { SeeDemoButton } from "@/components/SeeDemoButton";

export const metadata: Metadata = { title: "Demo" };

/** Ends the session and stays put; the button then opens the demo itself. */
async function endSession() {
  "use server";
  await signOut({ redirect: false });
}

/**
 * `/demo` for someone who is signed in. Visitors never see this page:
 * middleware sends them straight into the demo. The demo and your own data
 * are never open together in one browser, so nothing can cross between them.
 */
export default function DemoPage() {
  return (
    <div className="state-page">
      <h1>See the demo</h1>
      <p className="mute">You&apos;re signed in, so this browser shows your own money. Sign out to see the demo with made-up numbers, or open this address in a private window.</p>
      <SeeDemoButton signOut={endSession} />
    </div>
  );
}
