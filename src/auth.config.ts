import type { NextAuthConfig } from "next-auth";
import Google from "next-auth/providers/google";

/**
 * The part of the Auth.js setup that needs no database, shared by middleware
 * (which only reads the session cookie) and src/auth.ts (which adds the
 * invite check and the audit log).
 */
export const authConfig = {
  providers: [Google],
  pages: { signIn: "/signin", error: "/signin" },
  session: { strategy: "jwt", maxAge: 30 * 24 * 60 * 60 },
  trustHost: true,
} satisfies NextAuthConfig;
