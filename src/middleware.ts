import NextAuth from "next-auth";
import { NextResponse, type NextRequest } from "next/server";
import { authConfig } from "@/auth.config";
import { DEMO_PATH, inDemo, isDemoPage, withoutDemo } from "@/lib/appPath";
import { DEMO_COOKIE, DEMO_HEADER, PERSON_HEADER, accessMode, enabledDataSources, enabledModules, lockedMessage, ownerEmails } from "@/lib/config";
import { isOwnerOnlyPath } from "@/lib/ownerOnly";
import { LANDING_PATH, isOutsideApp } from "@/lib/landing";
import { homeHref, moduleForPath } from "@/lib/modules";
import { demoOnly } from "@/lib/brokers";
import { dataSourceForPath } from "@/lib/dataSources";
import { SIGN_IN_DONE_PATH, landingAddress, opensPage, safeReturnPath, withoutSessionRenewal } from "@/lib/signIn";

/** Routes with no session: the landing page, the ends of a sign-in, and the token routes that check their own Kite sync token. */
const isPublicPath = (pathname: string) => isOutsideApp(pathname) || pathname.startsWith("/api/auth") || pathname === "/api/portfolio/ingest" || pathname === "/api/finance/coin-ingest";

/** Sends the browser to another of Miradhana's addresses. */
const goTo = (request: NextRequest, address: string) => NextResponse.redirect(new URL(address, request.nextUrl.origin));

/** The app's first page on this install, or the demo's. */
const home = (inside: "app" | "demo") => (inside === "demo" ? inDemo(homeHref(enabledModules())) : homeHref(enabledModules()));

/** Nothing to open here: API routes answer 404 and pages go to the first page. */
const notFound = (request: NextRequest, inside: "app" | "demo" = "app") => (request.nextUrl.pathname.startsWith("/api/") ? NextResponse.json({ error: "not found" }, { status: 404 }) : goTo(request, home(inside)));

/**
 * Modules and data sources switched off for this install don't open at all:
 * their pages go to the first page and their API routes answer 404. With
 * Overview off, `/overview` goes to the first module that is on.
 */
function pluginGate(request: NextRequest, inside: "app" | "demo" = "app"): NextResponse | null {
  const pathname = withoutDemo(request.nextUrl.pathname);
  const moduleKey = moduleForPath(pathname);
  if (moduleKey && !enabledModules().includes(moduleKey)) return notFound(request, inside);
  const source = dataSourceForPath(pathname);
  if (source && !enabledDataSources().includes(source)) return notFound(request, inside);
  return null;
}

const { auth } = NextAuth(authConfig);

/** Lets a request through, marked as a demo visitor's or with the signed-in person's email. Whatever the browser sent under those names is dropped. A page of the demo is served by the app's page of the same name. */
function proceed(request: NextRequest, { demo = false, email }: { demo?: boolean; email?: string } = {}): NextResponse {
  const headers = new Headers(request.headers);
  headers.delete(DEMO_HEADER);
  headers.delete(PERSON_HEADER);
  if (email) headers.set(PERSON_HEADER, email);
  if (demo) headers.set(DEMO_HEADER, "1");
  if (!isDemoPage(request.nextUrl.pathname)) return NextResponse.next({ request: { headers } });
  const page = request.nextUrl.clone();
  page.pathname = withoutDemo(page.pathname);
  return NextResponse.rewrite(page, { request: { headers } });
}

/** Whether an address under `/demo` can't be one of its pages: the demo has no landing page, sign-in, API or demo of its own. */
const isNotADemoPage = (pathname: string) => isPublicPath(withoutDemo(pathname)) || ["/api", "/signin", DEMO_PATH].some((prefix) => withoutDemo(pathname) === prefix || withoutDemo(pathname).startsWith(`${prefix}/`));

/** A demo page with nobody signed in. The cookie lets the page's requests to `/api` be answered with the demo until the browser closes; it opens no page by itself. */
function openDemoPage(request: NextRequest): NextResponse {
  if (isNotADemoPage(request.nextUrl.pathname)) return goTo(request, home("demo"));
  const response = demoGate(request);
  if (!request.cookies.has(DEMO_COOKIE)) response.cookies.set(DEMO_COOKIE, "1", { httpOnly: true, sameSite: "lax", secure: request.nextUrl.protocol === "https:", path: "/" });
  return response;
}

/** Whether someone followed a link from one of the demo's pages, which can miss its `/demo` while the page is still starting. */
function cameFromDemo(request: NextRequest): boolean {
  const from = URL.parse(request.headers.get("referer") ?? "");
  return Boolean(from && from.host === request.headers.get("host") && isDemoPage(from.pathname));
}

/**
 * What a demo visitor may do: read, and ask the ready-made questions. Nothing
 * they send is saved, because everyone shares the one demo; owner pages and
 * broker sign-ins stay shut.
 */
function demoGate(request: NextRequest): NextResponse {
  const pathname = withoutDemo(request.nextUrl.pathname);
  const reads = request.method === "GET" || request.method === "HEAD";
  if (!reads && pathname !== "/api/ask") return NextResponse.json({ error: "Saving is off on the demo. Sign in to use your own data." }, { status: 403 });
  if (isOwnerOnlyPath(pathname) || dataSourceForPath(pathname)) return notFound(request, "demo");
  return pluginGate(request, "demo") ?? proceed(request, { demo: true });
}

/** With Google sign-in: a session is needed everywhere but the public routes and the demo (`/demo/...`, while the `demo` data source is on). A session always wins over the demo. Owners and invites are re-checked in every API route (`requireUser`). */
const googleGate = auth((request) => {
  const { pathname } = request.nextUrl;
  if (isPublicPath(pathname)) return pluginGate(request) ?? proceed(request);
  const email = request.auth?.user?.email?.toLowerCase();
  const demoOn = enabledDataSources().includes("demo");
  if (!email) {
    if (demoOn && pathname === DEMO_PATH) return goTo(request, home("demo"));
    if (demoOn && isDemoPage(pathname)) return openDemoPage(request);
    if (pathname.startsWith("/api/") && demoOn && request.cookies.has(DEMO_COOKIE)) return demoGate(request);
    if (pathname.startsWith("/api/")) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
    if (pathname === "/signin") return goTo(request, landingAddress(request.nextUrl.searchParams.get("error"), safeReturnPath(request.nextUrl.searchParams.get("callbackUrl"))));
    if (demoOn && opensPage(request) && cameFromDemo(request)) return goTo(request, inDemo(`${pathname}${request.nextUrl.search}`));
    return goTo(request, landingAddress(null, safeReturnPath(withoutDemo(pathname))));
  }
  // The old sign-in page, which people may have bookmarked.
  if (pathname === "/signin") return goTo(request, safeReturnPath(request.nextUrl.searchParams.get("callbackUrl")));
  if (isOwnerOnlyPath(pathname) && !ownerEmails.includes(email)) {
    if (pathname.startsWith("/api/")) return NextResponse.json({ error: "owners only" }, { status: 403 });
    return goTo(request, home("app"));
  }
  if (!demoOn && (pathname === DEMO_PATH || isDemoPage(pathname))) return notFound(request);
  // The page that offers to sign out first.
  if (isDemoPage(pathname)) return goTo(request, DEMO_PATH);
  return pluginGate(request) ?? proceed(request, { email });
});

/** Without sign-in: the app itself, or the public demo when made-up data is all there is, which then has its pages under `/demo` as everywhere else. */
function openGate(request: NextRequest): NextResponse {
  const { pathname } = request.nextUrl;
  const publicDemo = demoOnly(enabledDataSources());
  if (pathname === "/signin" || pathname === SIGN_IN_DONE_PATH) return goTo(request, LANDING_PATH);
  if (pathname === DEMO_PATH) return goTo(request, home(publicDemo ? "demo" : "app"));
  if (isDemoPage(pathname)) {
    if (!publicDemo) return goTo(request, `${withoutDemo(pathname)}${request.nextUrl.search}`);
    return isNotADemoPage(pathname) ? goTo(request, home("demo")) : (pluginGate(request, "demo") ?? proceed(request));
  }
  if (publicDemo && opensPage(request) && !isPublicPath(pathname) && !pathname.startsWith("/api/")) return goTo(request, inDemo(`${pathname}${request.nextUrl.search}`));
  return pluginGate(request) ?? NextResponse.next();
}

/**
 * Every request: open mode (no Google sign-in configured) serves the one
 * local user; Google mode needs a session; a half set up sign-in, or a hosted
 * database with none, serves nothing rather than opening up by accident.
 */
export default async function middleware(request: NextRequest, event: Parameters<typeof googleGate>[1]) {
  const mode = accessMode();
  if (mode === "locked") {
    return new NextResponse(lockedMessage(), { status: 503 });
  }
  // The landing page's first address, which people may have bookmarked.
  if (request.nextUrl.pathname === "/welcome") return goTo(request, `${LANDING_PATH}${request.nextUrl.search}`);
  if (mode === "open") return openGate(request);
  const response = await googleGate(request, event);
  // Opening a page keeps the session alive; anything else must not, or signing out could be undone by an answer still on its way.
  if (response && !opensPage(request)) withoutSessionRenewal(response.headers);
  return response;
}

export const config = {
  runtime: "nodejs",
  matcher: ["/((?!_next/static|_next/image|favicon.ico|icon.svg|apple-icon|manifest.webmanifest).*)"],
};
