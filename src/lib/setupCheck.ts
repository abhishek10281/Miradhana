/**
 * Setup check (`/setup`, owners only): which modules, data sources, storage,
 * sign-in pieces and Kite settings are plugged in, each with the fix. Pure: it reads an
 * environment object it is given and never returns a variable's value, only
 * whether it is there and looks right.
 */
import { readAskSettings } from "./askAnswers";
import type { MigrationState } from "./migrations";
import { MODULES, parseModuleList, unknownModules } from "./modules";
import { DATA_SOURCES, parseDataSources, unknownDataSources } from "./dataSources";

/** ok: in place · missing: Miradhana can't do what it was asked without it · warn: works, but should be fixed · info: optional, not set. */
export type CheckStatus = "ok" | "missing" | "warn" | "info";

/** One line of the setup check. `detail` and `fix` never contain secret values. */
export interface SetupCheck {
  id: string;
  label: string;
  status: CheckStatus;
  detail: string;
  fix?: string;
}

/** Environment variables as the server sees them (process.env, or a test object). */
export type Environment = Record<string, string | undefined>;

const present = (env: Environment, name: string) => Boolean(env[name]?.trim());

/** How a 32-byte key looks in base64, as MIRADHANA_ENCRYPTION_KEY must be. */
const isBase64Key = (value: string) => {
  const trimmed = value.trim();
  return /^[A-Za-z0-9+/]+={0,2}$/.test(trimmed) && Buffer.from(trimmed, "base64").length === 32;
};

/**
 * Whether a Supabase key is the one meant for browsers: a publishable key, or
 * the older anon key. Reads with it come back empty and saves are refused.
 */
function isBrowserSupabaseKey(key: string | undefined): boolean {
  const trimmed = key?.trim() ?? "";
  if (trimmed.startsWith("sb_publishable_")) return true;
  try {
    return JSON.parse(Buffer.from(trimmed.split(".")[1] ?? "", "base64url").toString("utf8")).role === "anon";
  } catch {
    return false;
  }
}

/** Every environment variable Miradhana reads, checked for presence and shape. Nothing is required: each missing piece says what it would add. */
export function environmentChecks(env: Environment): SetupCheck[] {
  const checks: SetupCheck[] = [];
  const unknownModuleNames = unknownModules(env.MIRADHANA_MODULES);
  checks.push(
    unknownModuleNames.length
      ? { id: "MIRADHANA_MODULES", label: "MIRADHANA_MODULES", status: "warn", detail: `Not modules, so ignored: ${unknownModuleNames.join(", ")}.`, fix: `Use any of ${MODULES.map((definition) => definition.key).join(", ")}, or all.` }
      : present(env, "MIRADHANA_MODULES")
        ? { id: "MIRADHANA_MODULES", label: "MIRADHANA_MODULES", status: "ok", detail: `On: ${parseModuleList(env.MIRADHANA_MODULES).join(", ")}.` }
        : { id: "MIRADHANA_MODULES", label: "MIRADHANA_MODULES", status: "info", detail: "Not set: every module is on." },
  );
  const unknownSourceNames = unknownDataSources(env.MIRADHANA_DATA_SOURCES);
  const sources = parseDataSources(env.MIRADHANA_DATA_SOURCES);
  checks.push(
    unknownSourceNames.length
      ? { id: "MIRADHANA_DATA_SOURCES", label: "MIRADHANA_DATA_SOURCES", status: "warn", detail: `Not data sources, so ignored: ${unknownSourceNames.join(", ")}.`, fix: `Use any of ${DATA_SOURCES.map((source) => source.key).join(", ")}, all or none.` }
      : { id: "MIRADHANA_DATA_SOURCES", label: "MIRADHANA_DATA_SOURCES", status: present(env, "MIRADHANA_DATA_SOURCES") ? "ok" : "info", detail: `${present(env, "MIRADHANA_DATA_SOURCES") ? "On" : "Not set, so the defaults are on"}: ${sources.join(", ") || "none"}.` },
  );

  const hasUrl = present(env, "SUPABASE_URL") || present(env, "NEXT_PUBLIC_SUPABASE_URL");
  const hasKey = present(env, "SUPABASE_SERVICE_ROLE_KEY");
  checks.push(
    hasUrl && isBrowserSupabaseKey(env.SUPABASE_SERVICE_ROLE_KEY)
      ? { id: "SUPABASE_URL", label: "SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY", status: "missing", detail: "SUPABASE_SERVICE_ROLE_KEY holds the publishable (anon) key, so pages load empty and nothing can be saved.", fix: "Use the secret key instead: Supabase, Project settings > API Keys > Secret keys (starts with sb_secret_), or the older service_role key. Then redeploy." }
      : hasUrl && hasKey
        ? { id: "SUPABASE_URL", label: "SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY", status: "ok", detail: "Your own database (Supabase or PostgREST)." }
        : hasUrl || hasKey
          ? { id: "SUPABASE_URL", label: "SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY", status: "missing", detail: "Only one of the two is set, so the built-in database is used instead.", fix: "Set both: the project URL and the service_role key (Project settings > API). Never prefix the key with NEXT_PUBLIC_." }
          : { id: "SUPABASE_URL", label: "SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY", status: "info", detail: present(env, "MIRADHANA_DATA_DIR") ? "Not set: the built-in database keeps your data in MIRADHANA_DATA_DIR." : "Not set: the built-in database keeps data in memory until the server restarts.", fix: "Optional: set MIRADHANA_DATA_DIR to keep data in a folder, or connect Supabase for a hosted install." },
  );

  const connectionString = present(env, "MIRADHANA_DATABASE_URL");
  checks.push(
    connectionString && hasUrl && hasKey
      ? { id: "MIRADHANA_DATABASE_URL", label: "MIRADHANA_DATABASE_URL", status: "warn", detail: "Set, but ignored: SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are used.", fix: "Remove one of the two." }
      : connectionString
        ? { id: "MIRADHANA_DATABASE_URL", label: "MIRADHANA_DATABASE_URL", status: "ok", detail: "Your own database, by connection string." }
        : { id: "MIRADHANA_DATABASE_URL", label: "MIRADHANA_DATABASE_URL", status: "info", detail: "Not set. An owner can also connect Postgres, MySQL, MariaDB or a SQLite file in Settings → Database, where the server keeps files." },
  );

  const signInNames = ["AUTH_SECRET", "AUTH_GOOGLE_ID", "AUTH_GOOGLE_SECRET", "MIRADHANA_OWNER_EMAILS"];
  const signInSet = signInNames.filter((name) => present(env, name));
  const secret = env.AUTH_SECRET?.trim() ?? "";
  if (!signInSet.length) {
    const hosted = (hasUrl && hasKey) || connectionString;
    checks.push(
      hosted && env.MIRADHANA_ALLOW_OPEN !== "true"
        ? { id: "sign-in", label: "Google sign-in", status: "missing", detail: "Your own database is connected but nobody can sign in, so the app serves nothing.", fix: "Set AUTH_SECRET, AUTH_GOOGLE_ID, AUTH_GOOGLE_SECRET and MIRADHANA_OWNER_EMAILS (or MIRADHANA_ALLOW_OPEN=true for a private network)." }
        : { id: "sign-in", label: "Google sign-in", status: "info", detail: "Not set: open mode, one local user and no sign-in. Fine on your own machine.", fix: "Before putting it on the internet, set AUTH_SECRET, AUTH_GOOGLE_ID, AUTH_GOOGLE_SECRET and MIRADHANA_OWNER_EMAILS." },
    );
  } else {
    for (const name of signInNames) {
      if (!present(env, name)) checks.push({ id: name, label: name, status: "missing", detail: "Google sign-in needs it; until it's set the app stays in open mode.", fix: name === "AUTH_SECRET" ? "Generate one with `openssl rand -base64 33`." : name === "MIRADHANA_OWNER_EMAILS" ? "Set it to your Google email (comma-separate several)." : "Create a Google OAuth client (Web application). See docs/self-hosting.md." });
      else if (name === "AUTH_SECRET" && secret.length < 32) checks.push({ id: name, label: name, status: "warn", detail: "Set, but shorter than 32 characters, so the Kite encryption key can't be derived from it.", fix: "Use `openssl rand -base64 33`, or set MIRADHANA_ENCRYPTION_KEY." });
      else if (name === "MIRADHANA_OWNER_EMAILS") {
        const owners = (env.MIRADHANA_OWNER_EMAILS ?? "").split(",").map((part) => part.trim()).filter(Boolean);
        checks.push({ id: name, label: name, status: "ok", detail: `${owners.length} owner${owners.length === 1 ? "" : "s"}.` });
      } else checks.push({ id: name, label: name, status: "ok", detail: "Set." });
    }
  }

  // A warning only when the owner listed a sign-in broker; the defaults switch them on too, but an empty environment stays all "info".
  const signInOn = present(env, "MIRADHANA_DATA_SOURCES") && sources.some((source) => source === "kite" || source === "kite-mcp" || source === "groww-mcp" || source === "indmoney-mcp");
  const encryptionKey = env.MIRADHANA_ENCRYPTION_KEY?.trim();
  checks.push(
    !encryptionKey
      ? { id: "MIRADHANA_ENCRYPTION_KEY", label: "MIRADHANA_ENCRYPTION_KEY", status: signInOn && secret.length < 32 ? "warn" : "info", detail: secret.length >= 32 ? "Not set: the key for broker tokens and Kite secrets is derived from AUTH_SECRET, so changing AUTH_SECRET makes them unreadable." : "Not set: Connect on Settings → Brokers can't sign in to Zerodha, Groww or INDmoney until a key is available.", fix: "`openssl rand -base64 32`." }
      : isBase64Key(encryptionKey)
        ? { id: "MIRADHANA_ENCRYPTION_KEY", label: "MIRADHANA_ENCRYPTION_KEY", status: "ok", detail: "Set (32 bytes)." }
        : { id: "MIRADHANA_ENCRYPTION_KEY", label: "MIRADHANA_ENCRYPTION_KEY", status: "missing", detail: "Set, but not 32 bytes in base64, so Kite secrets can't be encrypted.", fix: "Replace it with the output of `openssl rand -base64 32`." },
  );
  if (present(env, "MIRADHANA_ENCRYPTION_KEY_PREVIOUS"))
    checks.push(
      env.MIRADHANA_ENCRYPTION_KEY_PREVIOUS!.split(",").filter((part) => part.trim()).every(isBase64Key)
        ? { id: "MIRADHANA_ENCRYPTION_KEY_PREVIOUS", label: "MIRADHANA_ENCRYPTION_KEY_PREVIOUS", status: "info", detail: "Set: older keys still open saved secrets.", fix: "In Settings → Database, encrypt everything again, then remove it." }
        : { id: "MIRADHANA_ENCRYPTION_KEY_PREVIOUS", label: "MIRADHANA_ENCRYPTION_KEY_PREVIOUS", status: "missing", detail: "Set, but not 32 bytes in base64, so nothing can be encrypted or opened.", fix: "Put the earlier key there exactly as it was, or remove it." },
    );
  const ask = readAskSettings(env);
  checks.push(
    ask.problem
      ? { id: "MIRADHANA_ASK_ENGINE", label: "MIRADHANA_ASK_ENGINE", status: "warn", detail: ask.problem, fix: "Until it's fixed, Ask answers only the suggested questions. See docs/self-hosting.md." }
      : ask.engine === "local"
        ? { id: "MIRADHANA_ASK_ENGINE", label: "MIRADHANA_ASK_ENGINE", status: "ok", detail: `Ask uses ${ask.model} through Ollama; nothing leaves your network.` }
        : { id: "MIRADHANA_ASK_ENGINE", label: "MIRADHANA_ASK_ENGINE", status: "info", detail: "Not set to local: Ask answers only the suggested questions." },
  );
  checks.push({ id: "DATABASE_URL", label: "DATABASE_URL", status: "info", detail: "Only `npm run db:migrate` uses it, on your own machine or in CI; the app doesn't need it." });
  return checks;
}

/** Google sign-in: client configured, and the redirect URI to register for this deployment. */
export function googleChecks(env: Environment, origin: string): SetupCheck[] {
  const configured = present(env, "AUTH_GOOGLE_ID") && present(env, "AUTH_GOOGLE_SECRET");
  const clientId = env.AUTH_GOOGLE_ID?.trim() ?? "";
  const checks: SetupCheck[] = [
    configured
      ? { id: "google-client", label: "Google OAuth client", status: "ok", detail: "Client ID and secret are set." }
      : { id: "google-client", label: "Google OAuth client", status: "missing", detail: "Nobody can sign in.", fix: "Google Cloud Console > APIs & Services > Credentials > Create OAuth client ID (Web application)." },
    {
      id: "google-redirect",
      label: "Authorized redirect URI",
      status: "info",
      detail: `${origin}/api/auth/callback/google`,
      fix: "Add exactly this URI to the OAuth client. While the consent screen is in Testing, add each invited person as a test user or publish the app.",
    },
  ];
  if (clientId && !clientId.endsWith(".apps.googleusercontent.com")) {
    checks.push({ id: "google-client-shape", label: "Client ID format", status: "warn", detail: "AUTH_GOOGLE_ID doesn't end in .apps.googleusercontent.com.", fix: "Copy the Client ID (not the project number or the secret)." });
  }
  return checks;
}

/** Kite: quick connect server, the redirect URL for people's own Kite apps, and whether secrets can be encrypted. */
export function kiteChecks(env: Environment, origin: string, encryptionReady: boolean): SetupCheck[] {
  const mcpUrl = env.KITE_MCP_URL?.trim();
  return [
    mcpUrl
      ? /^https:\/\//.test(mcpUrl)
        ? { id: "kite-mcp", label: "Quick connect (Kite MCP)", status: "ok", detail: "Uses your own Kite MCP server from KITE_MCP_URL." }
        : { id: "kite-mcp", label: "Quick connect (Kite MCP)", status: "warn", detail: "KITE_MCP_URL isn't an https:// address.", fix: "Point it at https://, or unset it to use Zerodha's hosted server." }
      : { id: "kite-mcp", label: "Quick connect (Kite MCP)", status: "ok", detail: "Uses Zerodha's hosted server (https://mcp.kite.trade). No setup needed." },
    {
      id: "kite-redirect",
      label: "Own Kite app redirect URL",
      status: "info",
      detail: `${origin}/api/kite/callback`,
      fix: "Each person who uses their own Kite Connect app sets this as its Redirect URL on developers.kite.trade.",
    },
    encryptionReady
      ? { id: "kite-encryption", label: "Encryption of Kite secrets", status: "ok", detail: "Kite secrets and tokens can be encrypted." }
      : { id: "kite-encryption", label: "Encryption of Kite secrets", status: "missing", detail: "No usable key, so Kite logins can't be saved.", fix: "Set MIRADHANA_ENCRYPTION_KEY (`openssl rand -base64 32`) or an AUTH_SECRET of 32+ characters." },
  ];
}

/** The setup-check line for each migration file, from its state on the database. */
export function migrationChecks(states: { name: string; state: MigrationState }[], ledgerFound: boolean): SetupCheck[] {
  return states.map(({ name, state }) => {
    if (state === "recorded") return { id: name, label: name, status: "ok", detail: "Applied (recorded by db:migrate)." };
    if (state === "present") return { id: name, label: name, status: ledgerFound ? "warn" : "ok", detail: "Its tables exist, but it isn't recorded in schema_migrations.", fix: `Record it: \`npm run db:migrate -- --mark-applied=${name.slice(0, 4)}\`.` };
    if (state === "missing") return { id: name, label: name, status: "missing", detail: "Not applied: some of its tables are missing.", fix: "Run `npm run db:migrate` with DATABASE_URL set, or run the file in the Supabase SQL editor." };
    return { id: name, label: name, status: "info", detail: "Creates no tables, so it can only be confirmed from schema_migrations.", fix: "Run `npm run db:migrate` to apply and record it." };
  });
}

/** Counts per status, for the summary line at the top of /setup. */
export function summarize(checks: SetupCheck[]): Record<CheckStatus, number> {
  const counts: Record<CheckStatus, number> = { ok: 0, missing: 0, warn: 0, info: 0 };
  for (const check of checks) counts[check.status]++;
  return counts;
}
