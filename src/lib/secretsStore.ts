import "server-only";
import { db } from "@/lib/db";
import { decrypt, encrypt, encryptionSource, storedSecretState } from "@/lib/crypto";
import { readSavedDatabase, savedDatabaseVersion, writeSavedDatabase } from "@/lib/databaseFile";
import { forgetDatabase } from "@/lib/ownDatabase";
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
  for (const { table, keys, columns } of SECRET_COLUMNS) {
    const { data, error } = await db().from(table).select([...keys, ...columns].join(","));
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

/** Encrypts every secret that still uses an older key or format again, with the current key. Returns how many. */
export async function encryptAgain(): Promise<number> {
  // The database's own row goes last: replacing it reopens the connection the others are saved through.
  const outdated = (await storedSecrets()).filter((secret) => storedSecretState(secret.value, secret.context) === "outdated").reverse();
  for (const secret of outdated) await secret.replace(encrypt(decrypt(secret.value, secret.context), secret.context));
  return outdated.length;
}
