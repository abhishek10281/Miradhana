/* Unit tests for envelope encryption, the list of encrypted columns and the same-origin check. */
import { createCipheriv, randomBytes } from "node:crypto";
import { readMigrations } from "../src/lib/migrationFiles";
import { tablesCreatedBy } from "../src/lib/migrations";
import { fromOwnPage } from "../src/lib/sameOrigin";
import { keyId, openSecret, sealSecret, secretState } from "../src/lib/sealedSecrets";
import { SECRET_COLUMNS, secretContext } from "../src/lib/secretColumns";

let pass = 0;
let fail = 0;
const ok = (condition: boolean, message: string) => {
  if (condition) pass++;
  else fail++;
  console.log(condition ? "✓" : "✗", message);
};
const refuses = (work: () => unknown) => {
  try {
    work();
    return false;
  } catch {
    return true;
  }
};

const oldKey = randomBytes(32);
const newKey = randomBytes(32);
const keyring = { current: oldKey, previous: [] };
const rotated = { current: newKey, previous: [oldKey] };
const plain = "postgresql://owner:pässword@db.example.com/postgres";

const sealed = sealSecret(plain, "a", keyring);
ok(openSecret(sealed, "a", keyring) === plain, "a sealed secret opens again");
ok(!sealed.includes("example") && sealed !== sealSecret(plain, "a", keyring), "the sealed form shows nothing and is different every time");
ok(refuses(() => openSecret(sealed, "b", keyring)), "it doesn't open for another context");
const parts = sealed.split(".");
const other = sealSecret("other", "a", keyring).split(".");
ok(refuses(() => openSecret([parts[0], parts[1], other[2], parts[3]].join("."), "a", keyring)), "another secret's data key doesn't open it");
const flipped = parts[3].slice(0, -4) + (parts[3].endsWith("AAAA") ? "BBBB" : "AAAA");
ok(refuses(() => openSecret([...parts.slice(0, 3), flipped].join("."), "a", keyring)), "a changed value is refused");
ok(refuses(() => openSecret("plain text", "a", keyring)) && refuses(() => openSecret("v2.x.y.z", "a", keyring)), "anything else is refused");

ok(openSecret(sealed, "a", rotated) === plain && secretState(sealed, "a", rotated) === "outdated", "after a key change the old key still opens it, marked for encrypting again");
const again = sealSecret(openSecret(sealed, "a", rotated), "a", rotated);
ok(secretState(again, "a", { current: newKey, previous: [] }) === "current", "encrypted again, it no longer needs the old key");
ok(secretState(sealed, "a", { current: newKey, previous: [] }) === "unreadable", "without the old key it can't be opened");
ok(keyId(oldKey) !== keyId(newKey) && !oldKey.toString("hex").includes(keyId(oldKey)), "key ids tell keys apart without being part of them");

const initVector = randomBytes(12);
const cipher = createCipheriv("aes-256-gcm", oldKey, initVector);
const data = Buffer.concat([cipher.update("kite-secret", "utf8"), cipher.final()]);
const firstVersion = ["v1", initVector.toString("base64url"), cipher.getAuthTag().toString("base64url"), data.toString("base64url")].join(".");
ok(openSecret(firstVersion, "a", rotated) === "kite-secret" && secretState(firstVersion, "a", keyring) === "outdated", "secrets saved before envelope encryption still open, and ask to be encrypted again");

const migrations = readMigrations();
const encrypted = migrations.flatMap((file) => tablesCreatedBy(file.sql)).flatMap(({ table, columns }) => columns.filter((column) => column.endsWith("_enc")).map((column) => `${table}.${column}`));
ok([...new Set(encrypted)].sort().join() === SECRET_COLUMNS.flatMap(({ table, columns }) => columns.map((column) => `${table}.${column}`)).sort().join(), "SECRET_COLUMNS names every *_enc column in the migrations");
ok(secretContext("broker_connections", "access_token_enc", { user_id: "a", id: "b:c" }) !== secretContext("broker_connections", "access_token_enc", { user_id: "a:b", id: "c" }), "contexts of different rows never collide");

const from = (origin: string | null, host = "miradhana.example.com") => fromOwnPage(new Headers({ host, ...(origin ? { origin } : {}) }));
ok(from("https://miradhana.example.com") && from("http://localhost:3000", "localhost:3000"), "fromOwnPage: Miradhana's own pages");
ok(!from("https://evil.example") && !from(null) && !from("null") && !from("https://miradhana.example.com.evil.example"), "fromOwnPage: other sites, and no Origin at all, are refused");

console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
