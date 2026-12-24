import "server-only";
import { db } from "@/lib/db";
import { decrypt, encrypt, encryptionSource, storedSecretState } from "@/lib/crypto";
import { readSavedDatabase, savedDatabaseVersion, writeSavedDatabase } from "@/lib/databaseFile";
import { forgetDatabase } from "@/lib/ownDatabase";
import { peopleWithDatabases } from "@/lib/personDatabase";
import { SERVICE_TABLES } from "@/lib/personTables";
import { asPerson } from "@/lib/requestPerson";
import { DATABASE_CONTEXT, SECRET_COLUMNS, secretContext } from "@/lib/secretColumns";
import type { SecretState } from "@/lib/sealedSecrets";

/** Settings → Database → Encryption: where the key comes from and how many stored secrets are in which state. Counts only. */
export interface EncryptionView {
  source: "key" | "auth-secret" | null;
  counts: Record<SecretState, number>;
}

interface StoredSecret {
  value: string;
  context: string;
  /** saves the same secret sealed again, unless it changed in the meantime */
  replace: (sealed: string) => Promise<void>;
}

/** Every stored secret of this install: broker keys and tokens of everyone, and the saved database connection. */
async function storedSecrets(): Promise<StoredSecret[]> {
  const found: StoredSecret[] = [];
  if (savedDatabaseVersion()) {
    const value = readSavedDatabase();
    found.push({
      value,
      context: DATABASE_CONTEXT,
      replace: async (sealed) => {
        if (readSavedDatabase() !== value) return;
        writeSavedDatabase(sealed);
        forgetDatabase();
      },
    });
  }
  return [...found, ...(await secretsInTables(SECRET_COLUMNS))];
}

/** The secrets in these tables of the database in use, for everyone or for one person. */
async function secretsInTables(tables: readonly (typeof SECRET_COLUMNS)[number][], email?: string): Promise<StoredSecret[]> {
  const found: StoredSecret[] = [];
  for (const { table, keys, columns } of tables) {
    const rows = db().from(table).select([...keys, ...columns].join(","));
    const { data, error } = await (email ? rows.eq("user_id", email) : rows);
    if (error) throw new Error(error.message);
    for (const row of (data ?? []) as unknown as Record<string, string | null>[]) {
      const rowKeys = Object.fromEntries(keys.map((key) => [key, String(row[key])]));
      for (const column of columns) {
        const value = row[column];
        if (!value) continue;
        found.push({
          value,
          context: secretContext(table, column, rowKeys),
          replace: async (sealed) => {
            const { error: updateError } = await db().from(table).update({ [column]: sealed }).match(rowKeys).eq(column, value);
            if (updateError) throw new Error(updateError.message);
          },
        });
      }
    }
  }
  return found;
}

/** Counts the stored secrets by state. */
export async function encryptionView(): Promise<EncryptionView> {
  const counts: Record<SecretState, number> = { current: 0, outdated: 0, unreadable: 0 };
  const source = encryptionSource();
  if (source) for (const secret of await storedSecrets()) counts[storedSecretState(secret.value, secret.context)]++;
  return { source, counts };
}

/** Seals these secrets with the current key when they still use an older key or format. Returns how many. */
async function sealAgain(secrets: StoredSecret[]): Promise<number> {
  const outdated = secrets.filter((secret) => storedSecretState(secret.value, secret.context) === "outdated");
  for (const secret of outdated) await secret.replace(encrypt(decrypt(secret.value, secret.context), secret.context));
  return outdated.length;
}

/** Encrypts every secret that still uses an older key or format again, with the current key. Returns how many. Broker tokens in people's own databases are included when those answer; the others sign in to their brokers again. */
export async function encryptAgain(): Promise<number> {
  let sealed = 0;
  const personal = SECRET_COLUMNS.filter(({ table }) => !SERVICE_TABLES.includes(table));
  for (const email of await peopleWithDatabases()) {
    sealed += await asPerson(email, async () => sealAgain(await secretsInTables(personal, email))).catch(() => 0);
  }
  // The database's own row goes last: replacing it reopens the connection the others are saved through.
  return sealed + (await sealAgain((await storedSecrets()).reverse()));
}
