import { signOut } from "@/auth";

/**
 * Sign-out button (a server action). It reads no settings or session, because
 * the layout around it is prerendered at build time: the account menu, which
 * knows how this install is accessed, decides whether to show it.
 */
export function SignOut() {
  return (
    <form
      action={async () => {
        "use server";
        await signOut({ redirectTo: "/welcome" });
      }}
    >
      <button className="acct-item" type="submit" role="menuitem">
        Sign out
      </button>
    </form>
  );
}
