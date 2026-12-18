"use client";

import { useEffect } from "react";
import { reportClientError } from "@/lib/reportError";

/** Listens for uncaught errors and rejected promises in the browser and reports them (scrubbed) for owners to see in /setup. Renders nothing. */
export function ErrorReporter() {
  useEffect(() => {
    const onError = (event: ErrorEvent) => reportClientError("window", event.error ?? event.message);
    const onRejection = (event: PromiseRejectionEvent) => reportClientError("promise", event.reason);
    window.addEventListener("error", onError);
    window.addEventListener("unhandledrejection", onRejection);
    return () => {
      window.removeEventListener("error", onError);
      window.removeEventListener("unhandledrejection", onRejection);
    };
  }, []);
  return null;
}
