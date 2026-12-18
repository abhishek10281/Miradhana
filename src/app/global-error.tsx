"use client";

import { useEffect } from "react";
import { reportClientError } from "@/lib/reportError";

/** Last-resort boundary if the root layout itself fails. Kept dependency-free. */
export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => reportClientError("boundary", error, error.digest), [error]);
  return (
    <html lang="en">
      <body style={{ fontFamily: "system-ui, sans-serif", padding: 32, maxWidth: 560 }}>
        <h1 style={{ fontSize: 24 }}>Miradhana couldn&apos;t load</h1>
        <p>Something failed before the page could start. Your data in this browser is untouched.</p>
        <button onClick={reset} style={{ minHeight: 44, padding: "8px 16px", fontSize: 16 }}>
          Reload
        </button>
      </body>
    </html>
  );
}
