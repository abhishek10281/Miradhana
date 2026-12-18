import "server-only";
import { parseSchemeHistory, parseSchemeMeta, parseSearchResults, rankCandidates, schemeMatchesIsin, searchQueryFor, type NavPoint, type SchemeCandidate, type SchemeMeta } from "@/lib/fundData";

/**
 * Server-side calls to mfapi.in (free public NAV data, no key). Answers are
 * cached by Next.js for a day (NAVs change once a day), and a slow or broken
 * mfapi.in becomes `null` rather than an error, so pages stay calm.
 */

/** mfapi.in, or a mirror or local stand-in set in MFAPI_URL. */
const baseUrl = () => (process.env.MFAPI_URL || "https://api.mfapi.in").replace(/\/+$/, "");
/** NAVs are published once a day. */
const ONE_DAY_SECONDS = 86_400;
/** How long to wait for mfapi.in before giving up. */
const TIMEOUT_MS = 8_000;
/** Candidates whose ISIN is checked when matching a fund by name. */
const CANDIDATES_CHECKED = 8;

/** GET a JSON answer from mfapi.in, cached for a day; null when it doesn't answer or isn't JSON. */
async function getJson(path: string): Promise<unknown> {
  try {
    const response = await fetch(`${baseUrl()}${path}`, { next: { revalidate: ONE_DAY_SECONDS }, signal: AbortSignal.timeout(TIMEOUT_MS), headers: { accept: "application/json" } });
    if (!response.ok) return null;
    return await response.json();
  } catch {
    return null;
  }
}

/** A scheme's full NAV history (oldest first), or null when mfapi.in is unavailable or doesn't know the code. */
export async function schemeHistory(schemeCode: number): Promise<{ meta: SchemeMeta; navs: NavPoint[] } | null> {
  return parseSchemeHistory(await getJson(`/mf/${schemeCode}`));
}

/**
 * Find a fund's scheme code: search by name, then check the most likely
 * candidates' ISINs against the fund's ISIN (mfapi.in has no ISIN lookup).
 * `match` is set only on an exact ISIN match; otherwise the person picks
 * from `candidates`. Null when mfapi.in is unavailable.
 */
export async function matchScheme(isin: string | null, fundName: string): Promise<{ match: SchemeCandidate | null; candidates: SchemeCandidate[] } | null> {
  const query = searchQueryFor(fundName);
  if (!query) return { match: null, candidates: [] };
  const found = await getJson(`/mf/search?q=${encodeURIComponent(query)}`);
  if (found === null) return null;
  const candidates = rankCandidates(parseSearchResults(found), fundName).slice(0, 20);
  if (!isin) return { match: null, candidates };
  for (const candidate of candidates.slice(0, CANDIDATES_CHECKED)) {
    const latest = (await getJson(`/mf/${candidate.schemeCode}/latest`)) as { meta?: unknown } | null;
    const meta = parseSchemeMeta(latest?.meta);
    if (meta && schemeMatchesIsin(meta, isin)) return { match: candidate, candidates };
  }
  return { match: null, candidates };
}
