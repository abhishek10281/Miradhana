"use server";

import { cookies } from "next/headers";
import { signIn } from "@/auth";
import { DEMO_COOKIE } from "@/lib/config";
import { SIGN_IN_DONE_PATH, safeReturnPath } from "@/lib/signIn";

/** Google's sign-in address for the pop-up, which ends on the page that closes it. Leaves the demo first. */
export async function googleAddress(): Promise<string> {
  (await cookies()).delete(DEMO_COOKIE);
  return signIn("google", { redirect: false, redirectTo: SIGN_IN_DONE_PATH });
}

/** Goes to Google in the same tab, for phones and browsers that block the pop-up, then to the page asked for. Leaves the demo first. */
export async function signInHere(form: FormData): Promise<void> {
  (await cookies()).delete(DEMO_COOKIE);
  await signIn("google", { redirectTo: safeReturnPath(form.get("next")?.toString()) });
}
