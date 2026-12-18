import NextAuth from "next-auth";
import { authConfig } from "@/auth.config";
import { isAllowed } from "@/lib/access";
import { recordAudit } from "@/lib/auditDb";

/** Auth.js with Google: only verified owners and invited members get a session; each sign-in goes to the audit log. */
export const { handlers, auth, signIn, signOut } = NextAuth({
  ...authConfig,
  events: {
    /** Every successful Google sign-in goes to the audit log (Settings > Activity). */
    async signIn({ user }) {
      await recordAudit(user.email, "sign_in");
    },
  },
  callbacks: {
    /** Only verified Google accounts that are owners or invited members get a session. */
    async signIn({ account, profile }) {
      if (account?.provider !== "google") return false;
      const email = profile?.email?.toLowerCase();
      return Boolean(email && profile?.email_verified && (await isAllowed(email)));
    },
  },
});
