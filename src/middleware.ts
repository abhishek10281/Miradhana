import NextAuth from "next-auth";
import { NextResponse, type NextRequest } from "next/server";
import { authConfig } from "@/auth.config";
import { DEMO_COOKIE, DEMO_HEADER, PERSON_HEADER, accessMode, enabledDataSources, enabledModules, lockedMessage, ownerEmails } from "@/lib/config";
import { isOwnerOnlyPath } from "@/lib/ownerOnly";
import { LANDING_PATH, isOutsideApp } from "@/lib/landing";
import { homeHref, moduleForPath } from "@/lib/modules";
import { demoOnly } from "@/lib/brokers";
import { dataSourceForPath } from "@/lib/dataSources";
import { SIGN_IN_DONE_PATH, landingAddress, opensPage, safeReturnPath, withoutSessionRenewal } from "@/lib/signIn";

/** Routes with no session: the landing page, the end of sign-in, and the token routes that check their own Kite sync token. */
const isPublicPath = (pathname: string) => isOutsideApp(pathname) || pathname.startsWith("/api/auth") || pathname === "/api/portfolio/ingest" || pathname === "/api/finance/coin-ingest";

const notFound = (request: NextRequest) => (request.nextUrl.pathname.startsWith("/api/") ? NextResponse.json({ error: "not found" }, { status: 404 }) : NextResponse.redirect(new URL(homeHref(enabledModules()), request.nextUrl.origin)));

/**
 * Modules and data sources switched off for this install don't open at all:
 * their pages go home and their API routes answer 404. With Overview off, `/`
 * goes to the first module that is on.
 */
function pluginGate(request: NextRequest): NextResponse | null {
  const { pathname } = request.nextUrl;
  const modules = enabledModules();
  const moduleKey = moduleForPath(pathname);
  if (moduleKey && !modules.includes(moduleKey)) {
    if (pathname === "/") return NextResponse.redirect(new URL(homeHref(modules), request.nextUrl.origin));
    return notFound(request);
  }
  const source = dataSourceForPath(pathname);
  if (source && !enabledDataSources().includes(source)) return notFound(request);
  return null;
}

const { auth } = NextAuth(authConfig);

/** Lets a request through, marked as a demo visitor's or with the signed-in person's email. Whatever the browser sent under those names is dropped. */
function proceed(request: NextRequest, { demo = false, email }: { demo?: boolean; email?: string } = {}): NextResponse {
  const headers = new Headers(request.headers);
  headers.delete(DEMO_HEADER);
  headers.delete(PERSON_HEADER);
  if (email) headers.set(PERSON_HEADER, email);
  if (demo) headers.set(DEMO_HEADER, "1");
  return NextResponse.next({ request: { headers } });
}

/** The landing page, where a visitor to `/` starts. */
const toLanding = (request: NextRequest) => NextResponse.redirect(new URL(LANDING_PATH, request.nextUrl.origin));

/** `/demo` with nobody signed in: remembers the choice until the browser closes and opens the first page. */
function enterDemo(request: NextRequest): NextResponse {
  const response = NextResponse.redirect(new URL(homeHref(enabledModules()), request.nextUrl.origin));
  response.cookies.set(DEMO_COOKIE, "1", { httpOnly: true, sameSite: "lax", secure: request.nextUrl.protocol === "https:", path: "/" });
  return response;
}

/**
 * What a demo visitor may do: read, and ask the ready-made questions. Nothing
 * they send is saved, because everyone shares the one demo; owner pages and
 * broker sign-ins stay shut.
 */
function demoGate(request: NextRequest): NextResponse {
  const { pathname } = request.nextUrl;
  const reads = request.method === "GET" || request.method === "HEAD";
  if (!reads && pathname !== "/api/ask") return NextResponse.json({ error: "Saving is off on the demo. Sign in to use your own data." }, { status: 403 });
  if (isOwnerOnlyPath(pathname) || dataSourceForPath(pathname)) return notFound(request);
  return pluginGate(request) ?? proceed(request, { demo: true });
}

/** With Google sign-in: a session is needed everywhere but the public routes and the demo (`/demo`, while the `demo` data source is on). A session always wins over the demo. Owners and invites are re-checked in every API route (`requireUser`). */
const googleGate = auth((request) => {
  const { pathname } = request.nextUrl;
  if (isPublicPath(pathname)) return pluginGate(request) ?? proceed(request);
  const email = request.auth?.user?.email?.toLowerCase();
  const demoOn = enabledDataSources().includes("demo");
  if (!email) {
    if (demoOn && pathname === "/demo") return enterDemo(request);
    if (demoOn && request.cookies.has(DEMO_COOKIE)) return demoGate(request);
    if (pathname.startsWith("/api/")) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
    if (pathname === "/signin") return NextResponse.redirect(new URL(landingAddress(request.nextUrl.searchParams.get("error"), safeReturnPath(request.nextUrl.searchParams.get("callbackUrl"))), request.nextUrl.origin));
    return NextResponse.redirect(new URL(landingAddress(null, safeReturnPath(pathname)), request.nextUrl.origin));
  }
  // The old sign-in page, which people may have bookmarked.
  if (pathname === "/signin") return NextResponse.redirect(new URL(safeReturnPath(request.nextUrl.searchParams.get("callbackUrl")), request.nextUrl.origin));
  if (isOwnerOnlyPath(pathname) && !ownerEmails.includes(email)) {
    if (pathname.startsWith("/api/")) return NextResponse.json({ error: "owners only" }, { status: 403 });
    return NextResponse.redirect(new URL("/", request.nextUrl.origin));
  }
  if (pathname === "/demo" && !demoOn) return notFound(request);
  return pluginGate(request) ?? proceed(request, { email });
});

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
  if (mode === "open") {
    if (demoOnly(enabledDataSources())) {
      // The public demo: visitors read the landing page first, and /demo takes them in. Only opening the address counts, so the menu's Overview link still works for someone who came straight to another page.
      if (request.nextUrl.pathname === "/demo") return enterDemo(request);
      if (request.nextUrl.pathname === "/" && opensPage(request) && !request.cookies.has(DEMO_COOKIE)) return toLanding(request);
    }
    if (["/signin", SIGN_IN_DONE_PATH, "/demo"].includes(request.nextUrl.pathname)) return NextResponse.redirect(new URL("/", request.nextUrl.origin));
    return pluginGate(request) ?? NextResponse.next();
  }
  const response = await googleGate(request, event);
  // Opening a page keeps the session alive; anything else must not, or signing out could be undone by an answer still on its way.
  if (response && !opensPage(request)) withoutSessionRenewal(response.headers);
  return response;
}

export const config = {
  runtime: "nodejs",
  matcher: ["/((?!_next/static|_next/image|favicon.ico|icon.svg|apple-icon|manifest.webmanifest).*)"],
};
