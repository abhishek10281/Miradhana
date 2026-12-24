import { isOutsideApp } from "@/lib/landing";

/** Settings page where an invited person connects their own database. Owners have /settings/database. */
export const PERSON_DATABASE_PATH = "/settings/my-database";

/** Pages that work before someone has connected their own database: connecting it, their account, and everything outside the app. */
export const worksWithoutDatabase = (pathname: string) => pathname === PERSON_DATABASE_PATH || pathname === "/settings/account" || isOutsideApp(pathname);
