/**
 * Error reporting: cleaning what the browser or a server route reports so no
 * personal data is stored, and a small rate limit. Pure; saving lives in
 * `errorReportsDb.ts`.
 */

/** Where an error came from: the browser or a server route. */
type ErrorSource = "client" | "server";

/** What caught it: a React error boundary, a window error, an unhandled promise, or a server route. */
const ERROR_KINDS = ["boundary", "window", "promise", "route"] as const;

/** One kind of error report. */
type ErrorKind = (typeof ERROR_KINDS)[number];

/** A cleaned report, ready to store. */
export interface ErrorReport {
  source: ErrorSource;
  kind: ErrorKind;
  message: string;
  path: string | null;
  digest: string | null;
}

/** A stored report as the API returns it to owners. */
export interface StoredErrorReport extends ErrorReport {
  id: number;
  at: string;
}

const MAX_MESSAGE = 500;

/**
 * Removes personal data from error text: email addresses, URLs' query strings,
 * long numbers (amounts, phone and account numbers) and token-like strings.
 * Then collapses whitespace and trims to 500 characters.
 */
export function scrubErrorText(text: string): string {
  return text
    .replace(/[^\s@<>()"',;:]+@[^\s@<>()"',;:]+\.[a-z]{2,}/gi, "[email]")
    .replace(/(https?:\/\/[^\s?#"']+)[?#][^\s"']*/gi, "$1")
    .replace(/\b(?:eyJ[\w-]+\.[\w-]+\.[\w-]+|[A-Za-z0-9+/_-]{32,}={0,2})/g, "[token]")
    .replace(/\d[\d,.]{5,}\d/g, "[number]")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, MAX_MESSAGE);
}

/** A page or API path with no query string or fragment, and with long ids and emails replaced. */
export function scrubPath(path: unknown): string | null {
  if (typeof path !== "string" || !path.startsWith("/")) return null;
  const bare = path.split(/[?#]/)[0].slice(0, 200);
  return bare
    .split("/")
    .map((segment) => (segment.includes("@") || segment.includes("%40") ? "[email]" : /^[\w-]{24,}$/.test(segment) || /^\d{4,}$/.test(segment) ? "[id]" : segment))
    .join("/");
}

/** Validates and cleans what the browser posts to /api/errors. Returns null for anything unusable. */
export function cleanClientReport(body: unknown): ErrorReport | null {
  if (!body || typeof body !== "object") return null;
  const input = body as Record<string, unknown>;
  const kind = ERROR_KINDS.includes(input.kind as ErrorKind) && input.kind !== "route" ? (input.kind as ErrorKind) : null;
  if (!kind || typeof input.message !== "string") return null;
  const message = scrubErrorText(input.message);
  if (!message) return null;
  const digest = typeof input.digest === "string" && /^[\w-]{1,64}$/.test(input.digest) ? input.digest : null;
  return { source: "client", kind, message, path: scrubPath(input.path), digest };
}

/** Builds the report for an error thrown in a server route. */
export function serverReport(error: unknown, path: unknown): ErrorReport {
  const raw = error instanceof Error ? `${error.name}: ${error.message}` : String(error);
  const digest = error && typeof error === "object" && "digest" in error && typeof error.digest === "string" ? error.digest.slice(0, 64) : null;
  return { source: "server", kind: "route", message: scrubErrorText(raw) || "Unknown error", path: scrubPath(path), digest };
}

/**
 * A fixed-window rate limit kept in memory: at most `limit` events per key in
 * each `windowMs`. Stops one broken page from filling the table.
 */
export function createRateLimiter(limit: number, windowMs: number) {
  const windows = new Map<string, { start: number; count: number }>();
  return (key: string, now: number = Date.now()): boolean => {
    const window = windows.get(key);
    if (!window || now - window.start >= windowMs) {
      if (windows.size > 5000) windows.clear();
      windows.set(key, { start: now, count: 1 });
      return true;
    }
    window.count++;
    return window.count <= limit;
  };
}
