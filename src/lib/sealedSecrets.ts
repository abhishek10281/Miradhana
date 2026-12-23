/**
 * Envelope encryption for everything secret that Miradhana stores. Pure: the
 * keys are passed in, so it is unit-tested (scripts/test-sealed-secrets.ts);
 * src/lib/crypto.ts reads them from the environment.
 *
 * Each secret gets its own random 256-bit data key and is encrypted with it
 * (AES-256-GCM). The data key is stored beside it, itself encrypted with the
 * install's master key, which never leaves the environment. Both steps are
 * bound to the secret's context (which table, column and person it belongs
 * to), so an encrypted value copied to another row doesn't open there.
 *
 * Stored form: `v2.<master key id>.<sealed data key>.<sealed secret>`. The key
 * id is a fingerprint, so a rotated master key is recognised. Values from
 * before (`v1.<iv>.<tag>.<data>`, encrypted directly with the master key) still open.
 */
import { createCipheriv, createDecipheriv, createHmac, randomBytes } from "node:crypto";

/** The install's master keys: the one new secrets use, and older ones that may still open what they sealed. */
export interface Keyring {
  current: Buffer;
  previous: Buffer[];
}

/** How a stored secret stands: sealed with the current key, in need of sealing again (older key or format), or impossible to open. */
export type SecretState = "current" | "outdated" | "unreadable";

const IV_BYTES = 12;
const TAG_BYTES = 16;

/** A short fingerprint that names a master key without revealing anything about it. */
export const keyId = (key: Buffer) => createHmac("sha256", key).update("miradhana-key-id").digest("hex").slice(0, 12);

function gcmSeal(plain: Buffer, key: Buffer, context: string): string {
  const initVector = randomBytes(IV_BYTES);
  const cipher = createCipheriv("aes-256-gcm", key, initVector);
  cipher.setAAD(Buffer.from(context, "utf8"));
  const data = Buffer.concat([cipher.update(plain), cipher.final()]);
  return Buffer.concat([initVector, cipher.getAuthTag(), data]).toString("base64url");
}

function gcmOpen(sealed: string, key: Buffer, context: string): Buffer {
  const bytes = Buffer.from(sealed, "base64url");
  if (bytes.length < IV_BYTES + TAG_BYTES) throw new Error("unrecognised encrypted value");
  const decipher = createDecipheriv("aes-256-gcm", key, bytes.subarray(0, IV_BYTES), { authTagLength: TAG_BYTES });
  decipher.setAAD(Buffer.from(context, "utf8"));
  decipher.setAuthTag(bytes.subarray(IV_BYTES, IV_BYTES + TAG_BYTES));
  return Buffer.concat([decipher.update(bytes.subarray(IV_BYTES + TAG_BYTES)), decipher.final()]);
}

/** Encrypts a secret for one context, with a data key of its own. */
export function sealSecret(plain: string, context: string, keyring: Keyring): string {
  const dataKey = randomBytes(32);
  try {
    return ["v2", keyId(keyring.current), gcmSeal(dataKey, keyring.current, `key:${context}`), gcmSeal(Buffer.from(plain, "utf8"), dataKey, `secret:${context}`)].join(".");
  } finally {
    dataKey.fill(0);
  }
}

/** Opens a value from before envelope encryption, trying each key. */
function openFirstVersion(parts: string[], keyring: Keyring): string {
  const [, initVector, tag, data] = parts;
  if (!initVector || !tag || !data) throw new Error("unrecognised encrypted value");
  for (const key of [keyring.current, ...keyring.previous]) {
    try {
      const decipher = createDecipheriv("aes-256-gcm", key, Buffer.from(initVector, "base64url"), { authTagLength: TAG_BYTES });
      decipher.setAuthTag(Buffer.from(tag, "base64url"));
      return Buffer.concat([decipher.update(Buffer.from(data, "base64url")), decipher.final()]).toString("utf8");
    } catch {
      // not this key
    }
  }
  throw new Error("no key opens this value");
}

/** Decrypts a stored secret. Throws when no key fits, the value was changed, or it belongs to another context. */
export function openSecret(stored: string, context: string, keyring: Keyring): string {
  const parts = stored.split(".");
  if (parts[0] === "v1") return openFirstVersion(parts, keyring);
  const [version, id, sealedKey, sealedSecret] = parts;
  if (version !== "v2" || !id || !sealedKey || !sealedSecret) throw new Error("unrecognised encrypted value");
  const master = [keyring.current, ...keyring.previous].find((key) => keyId(key) === id);
  if (!master) throw new Error("no key opens this value");
  const dataKey = gcmOpen(sealedKey, master, `key:${context}`);
  try {
    return gcmOpen(sealedSecret, dataKey, `secret:${context}`).toString("utf8");
  } finally {
    dataKey.fill(0);
  }
}

/** Whether a stored secret opens, and whether it should be sealed again with the current key. */
export function secretState(stored: string, context: string, keyring: Keyring): SecretState {
  try {
    openSecret(stored, context, keyring);
  } catch {
    return "unreadable";
  }
  return stored.startsWith(`v2.${keyId(keyring.current)}.`) ? "current" : "outdated";
}
