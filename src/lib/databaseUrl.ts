/**
 * Database connection strings, as Settings → Database takes them. Pure:
 * reading the string, deciding which network addresses it may point at, and
 * turning a failed connection into a sentence that gives nothing away.
 * Tested in scripts/test-database-url.ts.
 */
import { BlockList, isIP } from "node:net";

/** The kinds of database Miradhana can use by connection string. MariaDB counts as MySQL. */
export type DatabaseKind = "postgres" | "mysql" | "sqlite";

/** A connection string taken apart. SQLite has only a `database`: the name of its file. `encrypted` is false only for `sslmode=disable` (`ssl-mode=DISABLED` on MySQL). */
export interface DatabaseSettings {
  kind: DatabaseKind;
  host: string;
  port: number;
  database: string;
  user: string;
  password: string;
  encrypted: boolean;
  /** the server's own certificate authority (PEM), for providers that don't use a public one */
  certificate?: string;
}

/** What Settings may show of a connection: where it goes and as whom, never the password. */
export type DatabaseSummary = Pick<DatabaseSettings, "kind" | "host" | "port" | "database" | "user" | "encrypted">;

/** The parts of a connection that are safe to show. */
export const summarizeDatabase = ({ kind, host, port, database, user, encrypted }: DatabaseSettings): DatabaseSummary => ({ kind, host, port, database, user, encrypted });

/** Parameters providers add that change nothing here: Miradhana always checks the certificate. */
const HARMLESS_PARAMETERS = new Set(["pgbouncer", "channel_binding", "connect_timeout", "application_name", "supa", "sslaccept", "charset"]);

/** What each scheme means: the kind of database, its usual port and an example to show. */
const SCHEMES: Record<string, { kind: DatabaseKind; port: number; example: string }> = {
  postgres: { kind: "postgres", port: 5432, example: "postgresql://user:password@host:5432/postgres" },
  postgresql: { kind: "postgres", port: 5432, example: "postgresql://user:password@host:5432/postgres" },
  mysql: { kind: "mysql", port: 3306, example: "mysql://user:password@host:3306/database" },
  mariadb: { kind: "mysql", port: 3306, example: "mariadb://user:password@host:3306/database" },
};
const MAX_URL = 2000;
const MAX_CERTIFICATE = 20_000;

const decode = (part: string) => {
  try {
    return decodeURIComponent(part);
  } catch {
    return null;
  }
};

/** Reads `sqlite:<file name>`. A name only: the server decides which folder its files are in (MIRADHANA_SQLITE_DIR). */
function parseSqliteName(trimmed: string): { settings: DatabaseSettings } | { problem: string } {
  const name = trimmed.replace(/^sqlite:(\/\/)?/i, "");
  if (!/^[a-z0-9][a-z0-9._-]{0,99}\.(db|sqlite|sqlite3)$/i.test(name)) return { problem: "For SQLite, give a file name without a folder, ending in .db: sqlite:miradhana.db" };
  return { settings: { kind: "sqlite", host: "", port: 0, database: name, user: "", password: "", encrypted: false } };
}

/** Reads `postgresql://user:password@host:port/database`, the same with `mysql://` or `mariadb://`, or `sqlite:<file name>`. Problems never repeat what was typed. */
export function parseDatabaseUrl(text: string, certificate?: string): { settings: DatabaseSettings } | { problem: string } {
  const trimmed = text.trim();
  if (!trimmed) return { problem: "Paste your database's connection string." };
  if (trimmed.length > MAX_URL) return { problem: "That's too long to be a connection string." };
  if (/^sqlite:/i.test(trimmed)) return parseSqliteName(trimmed);
  const scheme = SCHEMES[trimmed.match(/^([a-z]+):\/\//i)?.[1].toLowerCase() ?? ""];
  if (!scheme) return { problem: "The connection string should start with postgresql://, mysql://, mariadb:// or sqlite:" };
  let url: URL;
  try {
    // An ordinary web scheme, so the host is checked and normalised the way every URL parser does it.
    url = new URL(trimmed.replace(/^[a-z]+:/i, "http:"));
  } catch {
    return { problem: "That isn't a complete connection string. If the password has symbols like @, # or /, write them percent-encoded (@ is %40)." };
  }
  const host = url.hostname.replace(/^\[|\]$/g, "").replace(/\.$/, "").toLowerCase();
  const user = decode(url.username);
  const password = decode(url.password);
  const database = decode(url.pathname.slice(1)) || (scheme.kind === "postgres" ? "postgres" : "");
  if (user === null || password === null) return { problem: "The user name or password has a % that isn't part of a code like %40. Write % as %25." };
  if (host && !isIP(host) && !/^[a-z0-9]([a-z0-9._-]*[a-z0-9])?$/.test(host)) return { problem: "Use one plain host name in the connection string." };
  if (!host || !user) return { problem: "The connection string needs a user and a host: " + scheme.example };
  if (!database) return { problem: "Put the database's name at the end of the connection string: " + scheme.example };
  if (/^\[.*\]$|^<.*>$|YOUR[-_ ]?PASSWORD/i.test(password)) return { problem: "Replace the password placeholder in the connection string with your database password." };
  if (!password) return { problem: "The connection string has no password in it." };
  if (database.includes("/") || url.hash) return { problem: "That isn't a complete connection string. If the password has symbols like @, # or /, write them percent-encoded (@ is %40)." };
  // The http scheme drops :80 as its default, so read the port from the text when it is missing.
  const port = Number(url.port || (/:80(?:[/?]|$)/.test(trimmed.slice(trimmed.lastIndexOf("@"))) ? 80 : scheme.port));
  let encrypted = true;
  for (const [name, value] of url.searchParams) {
    if (name === "sslmode" || name === "ssl-mode") encrypted = !/^disabled?$/i.test(value);
    else if (name === "ssl") encrypted = value !== "false";
    else if (!HARMLESS_PARAMETERS.has(name)) return { problem: `Miradhana doesn't use the "${name.slice(0, 40)}" option. Take it out of the connection string.` };
  }
  const authority = certificate?.trim();
  if (authority && (authority.length > MAX_CERTIFICATE || !/^-----BEGIN CERTIFICATE-----[\s\S]+-----END CERTIFICATE-----$/.test(authority) || authority.includes("PRIVATE KEY")))
    return { problem: "The certificate should be the server's CA file: text that starts with -----BEGIN CERTIFICATE-----" };
  if (scheme.kind === "mysql" && encrypted && isIP(host)) return { problem: "Use the server's host name instead of its IP address, so its certificate can be checked." };
  return { settings: { kind: scheme.kind, host, port, database, user, password, encrypted, ...(authority ? { certificate: authority } : {}) } };
}

/** Where an address is: on the internet, on this machine or its private network, or somewhere no database lives. */
export type AddressKind = "public" | "private" | "forbidden";

const forbidden = new BlockList();
// "This" network, link-local (cloud metadata services live there), documentation, benchmarking, multicast and reserved.
for (const [network, prefix] of [["0.0.0.0", 8], ["169.254.0.0", 16], ["192.0.0.0", 24], ["192.0.2.0", 24], ["198.18.0.0", 15], ["198.51.100.0", 24], ["203.0.113.0", 24], ["224.0.0.0", 4], ["240.0.0.0", 4]] as const) forbidden.addSubnet(network, prefix, "ipv4");
// Unspecified, NAT64 and 6to4 (both can wrap any IPv4 address), Teredo, link-local, multicast.
for (const [network, prefix] of [["::", 128], ["64:ff9b::", 96], ["64:ff9b:1::", 48], ["2002::", 16], ["2001::", 32], ["fe80::", 10], ["ff00::", 8]] as const) forbidden.addSubnet(network, prefix, "ipv6");
// AWS's metadata service over IPv6.
forbidden.addAddress("fd00:ec2::254", "ipv6");
const onPrivateNetwork = new BlockList();
for (const [network, prefix] of [["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8], ["172.16.0.0", 12], ["192.168.0.0", 16]] as const) onPrivateNetwork.addSubnet(network, prefix, "ipv4");
for (const [network, prefix] of [["::1", 128], ["fc00::", 7]] as const) onPrivateNetwork.addSubnet(network, prefix, "ipv6");

/** An IPv4 address written as IPv6 (`::ffff:169.254.169.254`, or its hex form) back as IPv4; anything else unchanged. */
function unwrapIpv4(address: string): string {
  if (isIP(address) !== 6) return address;
  const canonical = new URL(`http://[${address.split("%")[0]}]`).hostname.slice(1, -1);
  const mapped = canonical.match(/^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/);
  if (!mapped) return canonical;
  const [high, low] = [parseInt(mapped[1], 16), parseInt(mapped[2], 16)];
  return [high >> 8, high & 255, low >> 8, low & 255].join(".");
}

/** Which kind of address a resolved IP is. Anything that isn't an IP is forbidden. */
export function addressKind(address: string): AddressKind {
  const plain = unwrapIpv4(address);
  const version = isIP(plain);
  if (!version) return "forbidden";
  const family = version === 4 ? "ipv4" : "ipv6";
  if (forbidden.check(plain, family)) return "forbidden";
  return onPrivateNetwork.check(plain, family) ? "private" : "public";
}

/**
 * Whether Miradhana may connect to a host that resolved to these addresses.
 * Every address counts, not just the first. A connection over the internet
 * must be encrypted; one on a private network is allowed only where the
 * install is itself private (`allowPrivate`). `personal` words the refusal for
 * an invited person, who can't change the server.
 */
export function destinationProblem(addresses: string[], options: { allowPrivate: boolean; encrypted: boolean; personal?: boolean }): string | null {
  const kinds = addresses.map(addressKind);
  if (!kinds.length || kinds.includes("forbidden")) return "Miradhana can't connect to that address.";
  if (kinds.includes("private") && !options.allowPrivate && options.personal) return "That address is on your own computer or network, which this Miradhana can't reach from its server. Use a cloud database, or run Miradhana on the same machine as your database.";
  if (kinds.includes("private") && !options.allowPrivate) return "That host is on a private network. Set it as MIRADHANA_DATABASE_URL on the server instead.";
  if (kinds.includes("public") && !options.encrypted) return "Over the internet the connection has to be encrypted. Take the option that turns encryption off out of the connection string.";
  return null;
}

/** Code on the answer to a query when its database couldn't be reached. */
export const UNREACHABLE = "unreachable";

/** Postgres's code for "permission denied": the database answered, but its tables are closed to the server. */
export const NO_ACCESS = "42501";

/** A problem worth showing as it is: written by Miradhana, with nothing secret in it. */
export class DatabaseProblem extends Error {}

/** A failed connection as one plain sentence, from its error code. Never the server's own words, which can name users and hosts. */
export function connectionProblem(error: unknown): string {
  const code = String((error as { code?: unknown } | null)?.code ?? "");
  if (code === "ERR_SQLITE_ERROR" || code === "EACCES" || code === "EROFS") return "The SQLite file can't be opened or written. Check that the server can write to MIRADHANA_SQLITE_DIR, that the disk isn't full, and that the file is a SQLite database.";
  if (code === "HANDSHAKE_SSL_ERROR") return connectionProblem({ code: "CERT_" });
  if (code === "PUBLIC_KEY_RETRIEVAL_NOT_ALLOWED") return "That server only takes passwords over an encrypted connection. Take the option that turns encryption off out of the connection string.";
  if (code === "28P01" || code === "28000" || code === "ER_ACCESS_DENIED_ERROR") return "The database refused the user name or password.";
  if (code === "3D000" || code === "ER_BAD_DB_ERROR") return "There is no database with that name on the server.";
  if (code === "42501" || /^ER_(DB|TABLE|COLUMN|SPECIFIC_)ACCESS_DENIED_ERROR$/.test(code)) return "That database user isn't allowed to do this. Use the user that owns the tables.";
  if (code === "53300" || code === "ER_CON_COUNT_ERROR" || code === "ER_USER_LIMIT_REACHED") return "The database has no free connections left. Try the pooler's connection string.";
  if (code === "ENOTFOUND" || code === "EAI_AGAIN") return "No server has that host name. Check the host in the connection string.";
  if (code === "ECONNREFUSED" || code === "EHOSTUNREACH" || code === "ENETUNREACH") return "Nothing answered at that host and port. For Supabase, use the session pooler's connection string if your server has no IPv6.";
  if (code === "SSL_NOT_SUPPORTED" || code === "HANDSHAKE_NO_SSL_SUPPORT") return "That server doesn't offer an encrypted connection.";
  if (/^(SELF_SIGNED|DEPTH_ZERO|UNABLE_TO|CERT_|ERR_TLS)/.test(code)) return "The server's certificate couldn't be checked. Add its CA certificate (Supabase: Project settings → Database → SSL configuration).";
  if (/TIMEOUT|TIMEDOUT/.test(code)) return "The database didn't answer in time. Check the host and port, and that it isn't paused.";
  return "Couldn't connect to the database. Check the connection string.";
}
