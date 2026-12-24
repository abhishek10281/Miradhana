import "server-only";
import { hkdfSync } from "node:crypto";
import { openSecret, sealSecret, secretState, type Keyring, type SecretState } from "@/lib/sealedSecrets";

/**
 * The install's encryption keys, from the environment, for secrets Miradhana
 * stores: broker keys and tokens in the database, and the database connection
 * string in a file. How they're sealed is in src/lib/sealedSecrets.ts.
 *
 * The master key is MIRADHANA_ENCRYPTION_KEY (32 random bytes, base64) when
 * set. Otherwise it is derived from AUTH_SECRET with HKDF-SHA256, so no extra
 * setting is needed; changing AUTH_SECRET then makes saved secrets unreadable.
 * To change the key, put the old one in MIRADHANA_ENCRYPTION_KEY_PREVIOUS
 * (comma-separated for several) until everything is encrypted again.
 */
const parseKey = (raw: string, name: string): Buffer => {
  const key = Buffer.from(raw.trim(), "base64");
  if (key.length !== 32) throw new Error(`${name} must be 32 bytes, base64-encoded`);
  return key;
};

/** The key made from AUTH_SECRET, or null when that is missing or too short. */
const derivedKey = (): Buffer | null => {
  const secret = process.env.AUTH_SECRET;
  return secret && secret.length >= 32 ? Buffer.from(hkdfSync("sha256", secret, "miradhana", "miradhana-kite-secrets-v1", 32)) : null;
};

function keyring(): Keyring {
  const own = process.env.MIRADHANA_ENCRYPTION_KEY?.trim();
  const derived = derivedKey();
  const current = own ? parseKey(own, "MIRADHANA_ENCRYPTION_KEY") : derived;
  if (!current) throw new Error("Set MIRADHANA_ENCRYPTION_KEY, or an AUTH_SECRET of at least 32 characters");
  const previous = (process.env.MIRADHANA_ENCRYPTION_KEY_PREVIOUS ?? "")
    .split(",")
    .filter((part) => part.trim())
    .map((part) => parseKey(part, "MIRADHANA_ENCRYPTION_KEY_PREVIOUS"));
  // Moving from the derived key to one of your own needs no extra step.
  if (own && derived) previous.push(derived);
  return { current, previous };
}

/** Where the master key comes from: its own setting, AUTH_SECRET, or nowhere (nothing can be encrypted). */
export function encryptionSource(): "key" | "auth-secret" | null {
  try {
    keyring();
    return process.env.MIRADHANA_ENCRYPTION_KEY?.trim() ? "key" : "auth-secret";
  } catch {
    return null;
  }
}

/** True when an encryption key is available (MIRADHANA_ENCRYPTION_KEY, or one derived from AUTH_SECRET). */
export const encryptionConfigured = () => encryptionSource() !== null;

/** Encrypts a secret for one context, e.g. `kite_connections.api_secret_enc:<person>`; it opens only with the same context. */
export const encrypt = (plain: string, context: string) => sealSecret(plain, context, keyring());

/** Decrypts text from `encrypt`. Throws if the key is gone, the value was changed or it belongs to another context. */
export const decrypt = (stored: string, context: string) => openSecret(stored, context, keyring());

/** Whether a stored secret opens, and whether it still uses an older key or format. */
export const storedSecretState = (stored: string, context: string): SecretState => secretState(stored, context, keyring());
