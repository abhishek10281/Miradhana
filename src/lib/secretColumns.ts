/**
 * Every database column that holds an encrypted secret, and what each value is
 * tied to. One list, so the code that saves a secret and the code that
 * encrypts everything again after a key change agree on the context. Pure;
 * `scripts/test-sealed-secrets.ts` checks it against the migrations.
 */
export const SECRET_COLUMNS = [
  { table: "kite_connections", keys: ["user_id"], columns: ["api_secret_enc", "access_token_enc"] },
  { table: "kite_mcp_connections", keys: ["user_id"], columns: ["access_token_enc"] },
  { table: "person_databases", keys: ["user_id"], columns: ["connection_enc"] },
  { table: "broker_connections", keys: ["user_id", "id"], columns: ["access_token_enc", "refresh_token_enc"] },
] as const;

/** A table with encrypted columns. */
export type SecretTable = (typeof SECRET_COLUMNS)[number]["table"];

/** What the saved database connection is encrypted for (it lives in a file, not a column). */
export const DATABASE_CONTEXT = "file:database";

/** The context of one stored secret: its table, column and row, so it can't be opened from anywhere else. */
export const secretContext = (table: SecretTable, column: string, row: Record<string, string>) => {
  const { keys } = SECRET_COLUMNS.find((entry) => entry.table === table)!;
  return `${table}.${column}:${JSON.stringify(keys.map((key) => row[key]))}`;
};
