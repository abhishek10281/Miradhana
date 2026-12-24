"use client";

import { AppLink } from "@/components/AppLink";
import { useEffect } from "react";
import { HOME_PATH } from "@/lib/appPath";
import { reportClientError } from "@/lib/reportError";

/** Route-level error boundary: one broken section never blanks the whole app. */
export default function RouteError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error(error);
    reportClientError("boundary", error, error.digest);
  }, [error]);
  return (
    <div className="state-page" role="alert">
      <h1>This section hit a snag</h1>
      <p className="mute">
        Something went wrong while showing this page. Your saved data is safe: it lives in this browser and wasn&apos;t touched.
      </p>
      <div className="row">
        <button className="btn primary" onClick={reset}>
          Try again
        </button>
        <AppLink className="btn" href={HOME_PATH}>
          Back to Overview
        </AppLink>
      </div>
      {error.digest && <p className="small mute">Reference: {error.digest}</p>}
    </div>
  );
}
