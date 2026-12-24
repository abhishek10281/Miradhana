import "server-only";
import { headers } from "next/headers";
import { DEMO_HEADER, accessMode } from "@/lib/config";

/**
 * True while answering a visitor of `/demo` on an install with Google sign-in.
 * Middleware alone decides that (it drops the header from every request it
 * doesn't mark itself), and only for someone with no session.
 */
export async function isDemoRequest(): Promise<boolean> {
  if (accessMode() !== "google") return false;
  try {
    return (await headers()).get(DEMO_HEADER) === "1";
  } catch {
    return false; // outside a request, such as the error log's own write
  }
}
