import "server-only";
import { NextResponse, type NextRequest } from "next/server";
import { dbConfigured } from "@/lib/db";
import { isAllowed } from "@/lib/access";
import { takeFromWindow, type RateWindow } from "@/lib/rateLimit";
import { syncTokenFromHeader } from "@/lib/kiteSync";
import { tokenOwner } from "@/lib/personalTokens";

/**
 * The Kite sync token check shared by the routes a Claude session or script
 * calls without a browser session (POST /api/portfolio/ingest and
 * POST /api/finance/coin-ingest): the token in the `Authorization: Bearer`
 * header, its owner's invite and access to Finance, and a limit on failed tries.
 */

/** The table holding Kite sync token hashes (migration 0007). */
export const SYNC_TOKEN_TABLE = "kite_sync_tokens";
/** Wrong or missing tokens allowed per address before it has to wait. */
const FAILURES_PER_WINDOW = 10;
const FAILURE_WINDOW_MS = 15 * 60_000;

// Failed attempts per client address, in memory (per server instance): it slows guessing; the 32-byte token is what keeps it safe.
const failures = new Map<string, RateWindow>();
const clientAddress = (request: NextRequest) => request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || request.headers.get("x-real-ip") || "unknown";
const tooManyFailures = (address: string) => {
  const window = failures.get(address);
  return Boolean(window && Date.now() - window.startedAt < FAILURE_WINDOW_MS && window.count >= FAILURES_PER_WINDOW);
};
const unauthorized = (address: string) => {
  if (failures.size > 10_000) failures.clear();
  failures.set(address, takeFromWindow(failures.get(address) ?? null, Date.now(), Number.MAX_SAFE_INTEGER, FAILURE_WINDOW_MS).window);
  return NextResponse.json({ error: "Missing or unknown Kite sync token. Send it as: Authorization: Bearer <token>." }, { status: 401, headers: { "www-authenticate": "Bearer" } });
};

/** The email the request's Kite sync token belongs to, or the answer to send instead (401, 429, 502 or 503). */
export async function syncTokenUser(request: NextRequest): Promise<{ email: string; response?: undefined } | { response: NextResponse; email?: undefined }> {
  const address = clientAddress(request);
  if (tooManyFailures(address)) return { response: NextResponse.json({ error: "Too many attempts. Try again later." }, { status: 429, headers: { "retry-after": String(FAILURE_WINDOW_MS / 1000) } }) };
  if (!dbConfigured()) return { response: NextResponse.json({ error: "Kite sync needs the database." }, { status: 503 }) };
  const token = syncTokenFromHeader(request.headers.get("authorization"));
  if (!token) return { response: unauthorized(address) };
  let email: string | null;
  try {
    email = await tokenOwner(SYNC_TOKEN_TABLE, token);
  } catch {
    return { response: NextResponse.json({ error: "Couldn't check the token. Try again." }, { status: 502 }) };
  }
  // A removed invite stops the token too.
  if (!email || !(await isAllowed(email))) return { response: unauthorized(address) };
  return { email };
}
