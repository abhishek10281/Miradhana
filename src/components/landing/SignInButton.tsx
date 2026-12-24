"use client";

import { useEffect, useRef } from "react";
import { googleAddress, signInHere } from "@/app/welcome/actions";
import { SIGN_IN_CHANNEL, landingAddress, type SignInResult } from "@/lib/signIn";

const POPUP = { width: 500, height: 660 };

function GoogleG() {
  return (
    <svg viewBox="0 0 18 18" width={18} height={18} aria-hidden>
      <path fill="#4285F4" d="M17.64 9.2c0-.64-.06-1.25-.16-1.84H9v3.48h4.84a4.14 4.14 0 0 1-1.8 2.72v2.26h2.92c1.7-1.57 2.68-3.88 2.68-6.62z" />
      <path fill="#34A853" d="M9 18c2.43 0 4.47-.8 5.96-2.18l-2.92-2.26c-.8.54-1.84.86-3.04.86-2.34 0-4.32-1.58-5.03-3.7H.96v2.33A9 9 0 0 0 9 18z" />
      <path fill="#FBBC05" d="M3.97 10.72A5.4 5.4 0 0 1 3.68 9c0-.6.1-1.18.29-1.72V4.95H.96A9 9 0 0 0 0 9c0 1.45.35 2.83.96 4.05l3.01-2.33z" />
      <path fill="#EA4335" d="M9 3.58c1.32 0 2.5.45 3.44 1.35l2.58-2.58A9 9 0 0 0 .96 4.95l3.01 2.33C4.68 5.16 6.66 3.58 9 3.58z" />
    </svg>
  );
}

/** An empty window in the middle of this one, or null on a phone or when the browser blocks it. It has to open within the click, before Google's address is known. */
function openPopup(): Window | null {
  if (window.matchMedia("(max-width: 700px), (pointer: coarse)").matches) return null;
  const left = Math.round(window.screenX + (window.outerWidth - POPUP.width) / 2);
  const top = Math.round(window.screenY + (window.outerHeight - POPUP.height) / 2);
  return window.open("", SIGN_IN_CHANNEL, `popup,width=${POPUP.width},height=${POPUP.height},left=${left},top=${top}`);
}

/**
 * Sign in with Google without leaving the landing page: Google opens in a
 * pop-up, and this page moves on to `next` once it reports back. On a phone,
 * with the pop-up blocked or without JavaScript, the form goes to Google in
 * the same tab instead.
 */
export function SignInButton({ next, label = "Sign in with Google", className }: { next: string; label?: string; className: string }) {
  const channel = useRef<BroadcastChannel | null>(null);
  useEffect(() => () => channel.current?.close(), []);

  const viaPopup = async (popup: Window) => {
    channel.current?.close();
    channel.current = new BroadcastChannel(SIGN_IN_CHANNEL);
    // A channel rather than window.opener, which Google's pages may cut off.
    channel.current.onmessage = (message: MessageEvent<SignInResult>) => window.location.assign(message.data.error ? landingAddress(message.data.error, next) : next);
    try {
      popup.location.href = await googleAddress();
    } catch {
      popup.close();
      window.location.assign(landingAddress("Configuration", next));
    }
  };

  return (
    <form
      action={signInHere}
      onSubmit={(event) => {
        const popup = openPopup();
        if (!popup) return;
        event.preventDefault();
        popup.focus();
        void viaPopup(popup);
      }}
    >
      <input type="hidden" name="next" value={next} />
      <button type="submit" className={className}>
        <GoogleG />
        {label}
      </button>
    </form>
  );
}
