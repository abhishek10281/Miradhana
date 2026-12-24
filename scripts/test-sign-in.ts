/** Tests for whether Google sign-in is off, half set up or ready (src/lib/signIn.ts) and the access mode that follows (src/lib/config.ts). */
import { accessMode, lockedMessage, supabaseUrl } from "../src/lib/config";
import { landingAddress, opensPage, parseOwnerEmails, safeReturnPath, signInProblem, signInSetup, withoutSessionRenewal } from "../src/lib/signIn";

let failed = 0;
/** Prints one assertion and counts it when it fails. */
const ok = (condition: boolean, label: string) => {
  console.log(`${condition ? "ok  " : "FAIL"} ${label}`);
  if (!condition) failed++;
};

const complete = { AUTH_SECRET: "session-secret", AUTH_GOOGLE_ID: "id.apps.googleusercontent.com", AUTH_GOOGLE_SECRET: "client-secret", MIRADHANA_OWNER_EMAILS: "Owner@Example.com" };

ok(parseOwnerEmails(" A@example.com, ,b@example.com ").join() === "a@example.com,b@example.com" && parseOwnerEmails(undefined).length === 0, "parseOwnerEmails: trimmed, lower case, blanks dropped");
ok(signInSetup({}).state === "off", "signInSetup: nothing set is off");
ok(signInSetup({ AUTH_SECRET: "session-secret" }).state === "off", "signInSetup: AUTH_SECRET alone is only the encryption key, so sign-in is off");
ok(signInSetup(complete).state === "ready" && signInSetup(complete).missing.length === 0, "signInSetup: all four are ready");
for (const name of Object.keys(complete)) {
  const setup = signInSetup({ ...complete, [name]: " " });
  ok(setup.state === "incomplete" && setup.missing.join() === name, `signInSetup: without ${name} it is incomplete and says so`);
}
ok(signInSetup({ ...complete, MIRADHANA_OWNER_EMAILS: " , " }).state === "incomplete", "signInSetup: an owner list with no email in it doesn't count");

const names = [...Object.keys(complete), "MIRADHANA_ALLOW_OPEN", "SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY", "MIRADHANA_DATABASE_URL"];
/** The access mode with exactly these variables set. */
const modeWith = (environment: Record<string, string>) => {
  for (const name of names) delete process.env[name];
  Object.assign(process.env, environment);
  return accessMode();
};
const supabase = { SUPABASE_URL: "https://x.supabase.co", SUPABASE_SERVICE_ROLE_KEY: "service-key" };
for (const written of ["https://x.supabase.co", "https://x.supabase.co/", " https://x.supabase.co/rest/v1\n", "https://x.supabase.co/rest/v1/"]) {
  modeWith({ SUPABASE_URL: written });
  ok(supabaseUrl() === "https://x.supabase.co", `supabaseUrl: ${JSON.stringify(written)} is the project's address`);
}
modeWith({ NEXT_PUBLIC_SUPABASE_URL: "http://127.0.0.1:54321" });
ok(supabaseUrl() === "http://127.0.0.1:54321", "supabaseUrl: a local address and the other name work too");
ok(modeWith({}) === "open" && supabaseUrl() === undefined, "supabaseUrl: not set stays not set");
ok(modeWith({}) === "open", "accessMode: no settings at all stays open (the demo)");
ok(modeWith({ AUTH_SECRET: "session-secret" }) === "open", "accessMode: AUTH_SECRET alone stays open");
ok(modeWith(complete) === "google" && modeWith({ ...complete, ...supabase }) === "google", "accessMode: complete sign-in is used with either database");
ok(modeWith({ ...complete, MIRADHANA_ALLOW_OPEN: "true" }) === "google", "accessMode: MIRADHANA_ALLOW_OPEN never switches a complete sign-in off");
ok(modeWith({ AUTH_GOOGLE_ID: "id" }) === "locked", "accessMode: a half set up sign-in is locked, not open");
ok(lockedMessage().includes("AUTH_SECRET, AUTH_GOOGLE_SECRET, MIRADHANA_OWNER_EMAILS,") && !lockedMessage().includes("AUTH_GOOGLE_ID"), "lockedMessage: names only what is missing");
ok(modeWith(supabase) === "locked" && lockedMessage().includes("database of its own"), "accessMode: a hosted database with no sign-in is locked");
const ownPostgres = { MIRADHANA_DATABASE_URL: "postgresql://miradhana@db.example.com/miradhana" };
ok(modeWith(ownPostgres) === "locked" && modeWith({ ...complete, ...ownPostgres }) === "google" && modeWith({ ...ownPostgres, MIRADHANA_ALLOW_OPEN: "true" }) === "open", "accessMode: your own Postgres is locked without sign-in, as Supabase is");
ok(modeWith({ AUTH_GOOGLE_ID: "id", MIRADHANA_ALLOW_OPEN: "true" }) === "open" && modeWith({ ...supabase, MIRADHANA_ALLOW_OPEN: "true" }) === "open", "accessMode: MIRADHANA_ALLOW_OPEN opens a locked install on purpose");

const asked = (method: string, headers: Record<string, string>) => opensPage({ method, headers: new Headers(headers) });
ok(asked("GET", { accept: "text/html,application/xhtml+xml" }), "opensPage: a browser opening an address");
ok(!asked("GET", { accept: "*/*" }) && !asked("GET", {}) && !asked("GET", { accept: "text/html", rsc: "1" }) && !asked("POST", { accept: "text/html" }), "opensPage: not data, prepared links or form posts");
const answer = new Headers();
for (const cookie of ["authjs.session-token=a; Path=/", "authjs.session-token.1=b; Path=/", "__Secure-authjs.session-token=c; Path=/", "miradhana-demo=1; Path=/", "authjs.csrf-token=d; Path=/"]) answer.append("set-cookie", cookie);
withoutSessionRenewal(answer);
ok(answer.getSetCookie().join("|") === "miradhana-demo=1; Path=/|authjs.csrf-token=d; Path=/", "withoutSessionRenewal: drops the session in every form, keeps the other cookies");

ok(safeReturnPath("/plan?tab=sips") === "/plan?tab=sips" && safeReturnPath("/overview") === "/overview", "safeReturnPath: keeps an address inside Miradhana");
ok(["//example.com", "/\\example.com", "/\t/example.com", "https://example.com", "javascript:alert(1)", "", null, undefined, "/", "/?error=AccessDenied", "/#planner"].every((path) => safeReturnPath(path) === "/overview"), "safeReturnPath: anything that could leave the site, and the landing page itself, becomes Overview");
ok(landingAddress(null, "/overview") === "/" && landingAddress("AccessDenied", "/plan") === "/?error=AccessDenied&callbackUrl=%2Fplan", "landingAddress: carries the reason and the page asked for");
ok(signInProblem(undefined) === null && signInProblem("AccessDenied")?.includes("invited") === true && signInProblem("<b>") === signInProblem("OAuthCallbackError"), "signInProblem: known reasons get their own line, the rest one general line");

process.exit(failed ? 1 : 0);
