/**
 * True when a browser sent this request from Miradhana's own pages: its Origin
 * is the address it was sent to. Guards the routes that change where data is
 * kept, on top of the session cookie being SameSite. A request with no Origin
 * (browsers always send one when they change something) is refused.
 */
export function fromOwnPage(headers: Headers): boolean {
  const origin = headers.get("origin");
  const host = headers.get("x-forwarded-host")?.split(",")[0].trim() || headers.get("host");
  if (!origin || !host) return false;
  try {
    return new URL(origin).host === host.toLowerCase();
  } catch {
    return false;
  }
}
