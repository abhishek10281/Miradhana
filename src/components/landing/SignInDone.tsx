"use client";

import { useEffect } from "react";
import { HOME_PATH } from "@/lib/appPath";
import { SIGN_IN_CHANNEL, landingAddress, type SignInResult } from "@/lib/signIn";

/** Ends the sign-in pop-up: reports to the page that opened it and closes. In an ordinary tab, which can't close itself, it goes on to the app or back to the landing page. */
export function SignInDone({ error }: SignInResult) {
  useEffect(() => {
    const channel = new BroadcastChannel(SIGN_IN_CHANNEL);
    channel.postMessage({ error } satisfies SignInResult);
    channel.close();
    window.close();
    const stillOpen = setTimeout(() => window.location.replace(error ? landingAddress(error, HOME_PATH) : HOME_PATH), 600);
    return () => clearTimeout(stillOpen);
  }, [error]);
  return (
    <p className="land-done" role="status">
      {error ? "Going back to Miradhana…" : "You're signed in. Opening Miradhana…"}
    </p>
  );
}
