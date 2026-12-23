import NextAuth from "next-auth";
import { NextResponse, type NextRequest } from "next/server";
import { authConfig } from "@/auth.config";
import { accessMode, enabledDataSources, enabledModules, lockedMessage, ownerEmails } from "@/lib/config";
import { isOwnerOnlyPath } from "@/lib/ownerOnly";
import { homeHref, moduleForPath } from "@/lib/modules";
import { dataSourceForPath } from "@/lib/dataSources";

/** Routes with no session: sign-in itself, and the token routes that check their own Kite sync token. */
const isPublicPath = (pathname: string) => pathname === "/signin" || pathname.startsWith("/api/auth") || pathname === "/api/portfolio/ingest" || pathname === "/api/finance/coin-ingest";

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

/** With Google sign-in: a session is needed everywhere but the public routes. Owners and invites are re-checked in every API route (`requireUser`). */
const googleGate = auth((request) => {
  const { pathname } = request.nextUrl;
  if (isPublicPath(pathname)) return pluginGate(request) ?? NextResponse.next();
  const email = request.auth?.user?.email?.toLowerCase();
  if (!email) {
    if (pathname.startsWith("/api/")) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
    const url = new URL("/signin", request.nextUrl.origin);
    if (pathname !== "/") url.searchParams.set("callbackUrl", pathname);
    return NextResponse.redirect(url);
  }
  if (isOwnerOnlyPath(pathname) && !ownerEmails.includes(email)) {
    if (pathname.startsWith("/api/")) return NextResponse.json({ error: "owners only" }, { status: 403 });
    return NextResponse.redirect(new URL("/", request.nextUrl.origin));
  }
  return pluginGate(request) ?? NextResponse.next();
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
    if (request.nextUrl.pathname === "/signin") return NextResponse.redirect(new URL("/", request.nextUrl.origin));
    return pluginGate(request) ?? NextResponse.next();
  }
  return googleGate(request, event);
}

export const config = {
  runtime: "nodejs",
  matcher: ["/((?!_next/static|_next/image|favicon.ico|icon.svg|apple-icon|manifest.webmanifest).*)"],
};
