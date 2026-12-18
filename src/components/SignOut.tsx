import { auth, signOut } from "@/auth";
import { accessMode } from "@/lib/config";

/** Sign-out button (a server action), only with Google sign-in. The account flyout in the menu places it. */
export async function SignOut() {
  if (accessMode() !== "google") return null;
  const session = await auth();
  if (!session?.user) return null;
  return (
    <form
      action={async () => {
        "use server";
        await signOut({ redirectTo: "/signin" });
      }}
    >
      <button className="acct-item" type="submit" role="menuitem">
        Sign out
      </button>
    </form>
  );
}
