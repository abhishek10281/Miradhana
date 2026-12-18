import "server-only";
import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from "node:crypto";

/**
 * AES-256-GCM for secrets stored in the database (Kite API secrets and daily
 * access tokens). Stored form: v1.<iv>.<tag>.<data>.
 *
 * The key is MIRADHANA_ENCRYPTION_KEY (32 random bytes, base64) when set.
 * Otherwise it is derived from AUTH_SECRET with HKDF-SHA256, so no extra
 * setting is needed. AUTH_SECRET is already server-only; changing it signs
 * everyone out and makes saved Kite secrets unreadable (people re-paste them).
 */
function key(): Buffer {
  const raw = process.env.MIRADHANA_ENCRYPTION_KEY;
  if (raw) {
    const buffer = Buffer.from(raw, "base64");
    if (buffer.length !== 32) throw new Error("MIRADHANA_ENCRYPTION_KEY must be 32 bytes, base64-encoded");
    return buffer;
  }
  const auth = process.env.AUTH_SECRET;
  if (!auth || auth.length < 32) throw new Error("Set MIRADHANA_ENCRYPTION_KEY, or an AUTH_SECRET of at least 32 characters");
  return Buffer.from(hkdfSync("sha256", auth, "miradhana", "miradhana-kite-secrets-v1", 32));
}

/** True when an encryption key is available (MIRADHANA_ENCRYPTION_KEY, or one derived from AUTH_SECRET). */
export const encryptionConfigured = () => {
  try {
    key();
    return true;
  } catch {
    return false;
  }
};

/** Encrypt text with AES-256-GCM. Output: `v1.<iv>.<tag>.<ciphertext>` in base64url. */
export function encrypt(plain: string): string {
  const initVector = randomBytes(12);
  const cipherGCM = createCipheriv("aes-256-gcm", key(), initVector);
  const data = Buffer.concat([cipherGCM.update(plain, "utf8"), cipherGCM.final()]);
  return ["v1", initVector.toString("base64url"), cipherGCM.getAuthTag().toString("base64url"), data.toString("base64url")].join(".");
}

/** Decrypt text produced by `encrypt`. Throws if the key changed or the data was tampered with. */
export function decrypt(stored: string): string {
  const [version, initVector, tag, data] = stored.split(".");
  if (version !== "v1" || !initVector || !tag || !data) throw new Error("unrecognised encrypted value");
  const decipherGCM = createDecipheriv("aes-256-gcm", key(), Buffer.from(initVector, "base64url"));
  decipherGCM.setAuthTag(Buffer.from(tag, "base64url"));
  return Buffer.concat([decipherGCM.update(Buffer.from(data, "base64url")), decipherGCM.final()]).toString("utf8");
}
