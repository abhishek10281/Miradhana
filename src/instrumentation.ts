/**
 * Next.js instrumentation hook. `onRequestError` runs for every error thrown
 * while rendering a page or running a route on the server; Miradhana saves a
 * scrubbed copy (no user, no query string) so owners see it in /setup.
 */
import type { Instrumentation } from "next";

/** Records an uncaught server error in `error_reports`. Never throws. */
export const onRequestError: Instrumentation.onRequestError = async (error, request) => {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  try {
    const [{ serverReport }, { saveErrorReport }] = await Promise.all([import("@/lib/errorReports"), import("@/lib/errorReportsDb")]);
    await saveErrorReport(serverReport(error, request.path));
  } catch {
    // Reporting must never cause another failure.
  }
};
