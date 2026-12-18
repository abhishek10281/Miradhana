import { NextResponse, type NextRequest } from "next/server";
import { requireUser } from "@/lib/apiAuth";
import { looksLikeIsin } from "@/lib/fundData";
import { matchScheme, schemeHistory } from "@/lib/mfapi";

export const dynamic = "force-dynamic";

/** Shown when mfapi.in doesn't answer; the page treats it as "try later". */
const UNAVAILABLE = { available: false, error: "mfapi.in didn't answer. NAV history will show when it's back." };
/** The browser may reuse an answer for an hour; the server keeps mfapi.in's for a day. */
const BROWSER_CACHE = { "cache-control": "private, max-age=3600" };

/**
 * GET /api/finance/fund-data: public NAV data from mfapi.in, fetched on the
 * server and cached for a day. Two forms:
 * - `?code=<scheme code>`: `{ available, meta, navs: [[YYYY-MM-DD, nav], ...] }`, oldest first.
 * - `?isin=<ISIN>&name=<fund name>`: `{ available, match, candidates }`, the
 *   scheme whose ISIN equals the fund's (when found) and name matches to pick from.
 * When mfapi.in is down the answer is still 200, with `available: false`.
 */
export async function GET(request: NextRequest) {
  const user = await requireUser();
  if (user.error) return user.error;
  const params = request.nextUrl.searchParams;
  const code = params.get("code");
  if (code) {
    if (!/^\d{3,7}$/.test(code)) return NextResponse.json({ error: "code must be an AMFI scheme code (digits)" }, { status: 400 });
    const history = await schemeHistory(Number(code));
    if (!history) return NextResponse.json(UNAVAILABLE);
    return NextResponse.json({ available: true, meta: history.meta, navs: history.navs.map((point) => [point.date, point.nav]) }, { headers: BROWSER_CACHE });
  }
  const name = (params.get("name") ?? "").slice(0, 200);
  const isin = params.get("isin");
  if (!name.trim()) return NextResponse.json({ error: "Send code, or name (and isin when known)." }, { status: 400 });
  const found = await matchScheme(isin && looksLikeIsin(isin) ? isin : null, name);
  if (!found) return NextResponse.json(UNAVAILABLE);
  return NextResponse.json({ available: true, ...found }, { headers: BROWSER_CACHE });
}
