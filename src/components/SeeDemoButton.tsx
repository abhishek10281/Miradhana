"use client";

/**
 * Signs out, then opens the demo with a full page load: a move inside the app
 * would keep the signed-in person's profile and holdings in this page's memory
 * and show them under the demo.
 */
export function SeeDemoButton({ signOut }: { signOut: () => Promise<void> }) {
  return (
    <form
      action={async () => {
        await signOut();
        window.location.assign("/demo");
      }}
    >
      <button type="submit" className="btn primary">
        Sign out and see the demo
      </button>
    </form>
  );
}
