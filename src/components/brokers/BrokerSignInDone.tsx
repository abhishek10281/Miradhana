"use client";

import { useEffect } from "react";
import { BROKER_SIGN_IN_CHANNEL, afterBrokerSignIn } from "@/lib/brokerSignIn";

/** Ends a broker's sign-in pop-up: reports to the page that opened it and closes. In an ordinary tab, which can't close itself, it goes on to Settings → Brokers. */
export function BrokerSignInDone() {
  useEffect(() => {
    const channel = new BroadcastChannel(BROKER_SIGN_IN_CHANNEL);
    channel.postMessage(window.location.search);
    channel.close();
    window.close();
    const stillOpen = setTimeout(() => window.location.replace(afterBrokerSignIn("/settings/brokers", window.location.search)), 600);
    return () => clearTimeout(stillOpen);
  }, []);
  return (
    <p className="land-done" role="status">
      Going back to Miradhana…
    </p>
  );
}
