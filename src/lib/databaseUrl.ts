/**
 * Database connection strings, as Settings → Database takes them. Pure:
 * reading the string, deciding which network addresses it may point at, and
 * turning a failed connection into a sentence that gives nothing away.
 * Tested in scripts/test-database-url.ts.
 */
import { BlockList, isIP } from "node:net";

/** A connection string taken apart. `encrypted` is false only for `sslmode=disable`. */
export interface DatabaseSettings {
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
export type DatabaseSummary = Pick<DatabaseSettings, "host" | "port" | "database" | "user" | "encrypted">;

/** The parts of a connection that are safe to show. */
export const summarizeDatabase = ({ host, port, database, user, encrypted }: DatabaseSettings): DatabaseSummary => ({ host, port, database, user, encrypted });

/** Parameters providers add that change nothing here: Miradhana always checks the certificate. */
const HARMLESS_PARAMETERS = new Set(["pgbouncer", "channel_binding", "connect_timeout", "application_name", "supa"]);
const MAX_URL = 2000;
const MAX_CERTIFICATE = 20_000;

const decode = (part: string) => {
  try {
    return decodeURIComponent(part);
  } catch {
    return null;
  }
};

/** Reads `postgresql://user:password@host:port/database`. Problems never repeat what was typed. */
export function parseDatabaseUrl(text: string, certificate?: string): { settings: DatabaseSettings } | { problem: string } {
  const trimmed = text.trim();
  if (!trimmed) return { problem: "Paste your database's connection string." };
  if (trimmed.length > MAX_URL) return { problem: "That's too long to be a connection string." };
  if (!/^postgres(ql)?:\/\//i.test(trimmed)) return { problem: "The connection string should start with postgresql://" };
  let url: URL;
  try {
    // An ordinary web scheme, so the host is checked and normalised the way every URL parser does it.
    url = new URL(trimmed.replace(/^postgres(ql)?:/i, "http:"));
  } catch {
    return { problem: "That isn't a complete connection string. If the password has symbols like @, # or /, write them percent-encoded (@ is %40)." };
  }
  const host = url.hostname.replace(/^\[|\]$/g, "").replace(/\.$/, "").toLowerCase();
  const user = decode(url.username);
  const password = decode(url.password);
  const database = decode(url.pathname.slice(1)) || "postgres";
  if (user === null || password === null) return { problem: "The user name or password has a % that isn't part of a code like %40. Write % as %25." };
  if (host && !isIP(host) && !/^[a-z0-9]([a-z0-9._-]*[a-z0-9])?$/.test(host)) return { problem: "Use one plain host name in the connection string." };
  if (!host || !user) return { problem: "The connection string needs a user and a host: postgresql://user:password@host:5432/postgres" };
  if (/^\[.*\]$|^<.*>$|YOUR[-_ ]?PASSWORD/i.test(password)) return { problem: "Replace the password placeholder in the connection string with your database password." };
  if (!password) return { problem: "The connection string has no password in it." };
  if (database.includes("/") || url.hash) return { problem: "That isn't a complete connection string. If the password has symbols like @, # or /, write them percent-encoded (@ is %40)." };
  // The http scheme drops :80 as its default, so read the port from the text when it is missing.
  const port = Number(url.port || (/:80(?:[/?]|$)/.test(trimmed.slice(trimmed.lastIndexOf("@"))) ? 80 : 5432));
  let encrypted = true;
  for (const [name, value] of url.searchParams) {
    if (name === "sslmode") encrypted = value !== "disable";
    else if (!HARMLESS_PARAMETERS.has(name)) return { problem: `Miradhana doesn't use the "${name.slice(0, 40)}" option. Take it out of the connection string.` };
  }
  const authority = certificate?.trim();
  if (authority && (authority.length > MAX_CERTIFICATE || !/^-----BEGIN CERTIFICATE-----[\s\S]+-----END CERTIFICATE-----$/.test(authority) || authority.includes("PRIVATE KEY")))
    return { problem: "The certificate should be the server's CA file: text that starts with -----BEGIN CERTIFICATE-----" };
  return { settings: { host, port, database, user, password, encrypted, ...(authority ? { certificate: authority } : {}) } };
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
 * install is itself private (`allowPrivate`).
 */
export function destinationProblem(addresses: string[], options: { allowPrivate: boolean; encrypted: boolean }): string | null {
  const kinds = addresses.map(addressKind);
  if (!kinds.length || kinds.includes("forbidden")) return "Miradhana can't connect to that address.";
  if (kinds.includes("private") && !options.allowPrivate) return "That host is on a private network. Set it as MIRADHANA_DATABASE_URL on the server instead.";
  if (kinds.includes("public") && !options.encrypted) return "Over the internet the connection has to be encrypted. Take sslmode=disable out of the connection string.";
  return null;
}

/** A failed connection as one plain sentence, from its error code. Never the server's own words, which can name users and hosts. */
export function connectionProblem(error: unknown): string {
  const code = String((error as { code?: unknown } | null)?.code ?? "");
  if (code === "28P01" || code === "28000") return "The database refused the user name or password.";
  if (code === "3D000") return "There is no database with that name on the server.";
  if (code === "42501") return "That database user isn't allowed to do this. Use the user that owns the tables.";
  if (code === "53300") return "The database has no free connections left. Try the pooler's connection string.";
  if (code === "ENOTFOUND" || code === "EAI_AGAIN") return "No server has that host name. Check the host in the connection string.";
  if (code === "ECONNREFUSED" || code === "EHOSTUNREACH" || code === "ENETUNREACH") return "Nothing answered at that host and port. For Supabase, use the session pooler's connection string if your server has no IPv6.";
  if (code === "SSL_NOT_SUPPORTED") return "That server doesn't offer an encrypted connection.";
  if (/^(SELF_SIGNED|DEPTH_ZERO|UNABLE_TO|CERT_|ERR_TLS)/.test(code)) return "The server's certificate couldn't be checked. Add its CA certificate (Supabase: Project settings → Database → SSL configuration).";
  if (/TIMEOUT|TIMEDOUT/.test(code)) return "The database didn't answer in time. Check the host and port, and that it isn't paused.";
  return "Couldn't connect to the database. Check the connection string.";
}
