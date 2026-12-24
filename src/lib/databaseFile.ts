/**
 * The file that keeps the connection saved in Settings → Database. It can't
 * live in the database it points to, so it is one encrypted file outside it:
 * `database.sealed` in MIRADHANA_SECRETS_DIR (default `.miradhana-secrets` in
 * the app's folder), readable only by the user the app runs as. This module
 * moves the sealed text; src/lib/databaseSettings.ts seals and opens it.
 */
import { randomBytes } from "node:crypto";
import { accessSync, chmodSync, constants, existsSync, mkdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

const folder = () => process.env.MIRADHANA_SECRETS_DIR?.trim() || join(process.cwd(), ".miradhana-secrets");
const filePath = () => join(folder(), "database.sealed");

/** Which saved connection is in the file now (changes whenever it is saved), or null when there is none. */
export function savedDatabaseVersion(): string | null {
  try {
    const stats = statSync(filePath());
    return `${stats.ino}:${stats.mtimeMs}:${stats.size}`;
  } catch (error) {
    // Only a missing file means "nothing saved": one that can't be read must not look like no database at all.
    if (["ENOENT", "ENOTDIR"].includes((error as NodeJS.ErrnoException).code ?? "")) return null;
    return "unreadable";
  }
}

/** The sealed connection. Throws when it is missing or can't be read. */
export const readSavedDatabase = () => readFileSync(filePath(), "utf8");

/** Replaces the sealed connection in one step, so a crash never leaves half a file. */
export function writeSavedDatabase(sealed: string) {
  mkdirSync(folder(), { recursive: true, mode: 0o700 });
  chmodSync(folder(), 0o700);
  const draft = join(folder(), `.database-${randomBytes(6).toString("hex")}`);
  try {
    writeFileSync(draft, sealed, { mode: 0o600, flag: "wx" });
    renameSync(draft, filePath());
  } finally {
    rmSync(draft, { force: true });
  }
}

/** Forgets the saved connection. */
export const removeSavedDatabase = () => rmSync(filePath(), { force: true });

/** Whether this is a host that runs each request on a disk that is read-only or thrown away. */
export const serverless = () => Boolean(process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME || process.env.NETLIFY || process.env.K_SERVICE);

/** Whether a file saved now would still be there tomorrow: not on serverless hosts, nor where the folder can't be written. */
export function hostKeepsFiles(): boolean {
  if (serverless()) return false;
  try {
    accessSync(existsSync(folder()) ? folder() : dirname(folder()), constants.W_OK);
    return true;
  } catch {
    return false;
  }
}
