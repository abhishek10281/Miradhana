"use client";

import { useEffect, useRef, type AnchorHTMLAttributes, type MouseEvent } from "react";
import { BROKER_SIGN_IN_CHANNEL, afterBrokerSignIn, popupSignInAddress } from "@/lib/brokerSignIn";
import { openPopup } from "@/lib/popup";

/**
 * A link to a broker's sign-in that leaves this page open: the broker opens in
 * a pop-up, and this page reloads with the outcome once it reports back. On a
 * phone, with the pop-up blocked or a new tab asked for, it is an ordinary link.
 */
export function BrokerSignInLink({ href, ...link }: AnchorHTMLAttributes<HTMLAnchorElement> & { href: string }) {
  const channel = useRef<BroadcastChannel | null>(null);
  useEffect(() => () => channel.current?.close(), []);

  const viaPopup = (event: MouseEvent<HTMLAnchorElement>) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const popup = openPopup(BROKER_SIGN_IN_CHANNEL, popupSignInAddress(href));
    if (!popup) return;
    event.preventDefault();
    popup.focus();
    channel.current?.close();
    channel.current = new BroadcastChannel(BROKER_SIGN_IN_CHANNEL);
    // A channel rather than window.opener, which a broker's pages may cut off.
    channel.current.onmessage = (message: MessageEvent<string>) => window.location.assign(afterBrokerSignIn(window.location.pathname, message.data));
  };

  return <a {...link} href={href} onClick={viaPopup} />;
}
