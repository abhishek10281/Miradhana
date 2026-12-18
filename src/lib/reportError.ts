"use client";

/**
 * Sends an error the browser caught to /api/errors. The server scrubs the
 * message; here we only keep the page path (no query string), skip repeats
 * and stop after 10 reports per page load. Never throws.
 */
const sent = new Set<string>();
const MAX_REPORTS_PER_LOAD = 10;

/** What caught the error in the browser. */
export type ClientErrorKind = "boundary" | "window" | "promise";

/** Reports one browser error (best effort, fire and forget). */
export function reportClientError(kind: ClientErrorKind, error: unknown, digest?: string): void {
  try {
    const message = error instanceof Error ? `${error.name}: ${error.message}` : typeof error === "string" ? error : "Unknown error";
    const signature = `${kind}|${message}`;
    if (sent.has(signature) || sent.size >= MAX_REPORTS_PER_LOAD) return;
    sent.add(signature);
    const body = JSON.stringify({ kind, message: message.slice(0, 2000), path: window.location.pathname, digest });
    void fetch("/api/errors", { method: "POST", headers: { "content-type": "application/json" }, body, keepalive: true }).catch(() => undefined);
  } catch {
    // Reporting must never cause another error.
  }
}
