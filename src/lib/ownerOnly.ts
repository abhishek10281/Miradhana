/** Pages and API routes only owners (MIRADHANA_OWNER_EMAILS) may open. Checked in middleware and again in each route. */

const OWNER_ONLY_PREFIXES = ["/setup", "/api/setup", "/settings/database", "/api/settings"];

/** True for the setup check, Settings → Database, their API routes and anything under them. */
export const isOwnerOnlyPath = (path: string) => OWNER_ONLY_PREFIXES.some((prefix) => path === prefix || path.startsWith(`${prefix}/`));
