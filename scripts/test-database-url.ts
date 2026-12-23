/* Unit tests for connection strings: reading them, where they may point, and what a failure says. */
import { addressKind, connectionProblem, destinationProblem, parseDatabaseUrl, summarizeDatabase } from "../src/lib/databaseUrl";

let pass = 0;
let fail = 0;
const ok = (condition: boolean, message: string) => {
  if (condition) pass++;
  else fail++;
  console.log(condition ? "✓" : "✗", message);
};
const settings = (text: string, certificate?: string) => {
  const parsed = parseDatabaseUrl(text, certificate);
  return "settings" in parsed ? parsed.settings : null;
};
const problem = (text: string, certificate?: string) => {
  const parsed = parseDatabaseUrl(text, certificate);
  return "problem" in parsed ? parsed.problem : "";
};

const supabase = settings(" postgresql://postgres.abc:p%40ss%2Fword@AWS-0.pooler.supabase.com:5432/postgres?sslmode=require&pgbouncer=true ");
ok(supabase?.host === "aws-0.pooler.supabase.com" && supabase.password === "p@ss/word" && supabase.user === "postgres.abc" && supabase.encrypted, "a Supabase pooler string, with a percent-encoded password");
ok(settings("postgres://a:b@host")?.port === 5432 && settings("postgres://a:b@host")?.database === "postgres" && settings("postgres://a:b@host:80/x")?.port === 80, "port and database defaults");
ok(settings("postgresql://a:b@[::1]:6432/x")?.host === "::1" && settings("postgresql://a:b@localhost/x?sslmode=disable")?.encrypted === false, "IPv6 hosts and sslmode=disable");
for (const text of ["", "mysql://a:b@host/x", "postgresql://host/x", "postgresql://a@host/x", "postgresql://a:[YOUR-PASSWORD]@host/x", "postgresql://a:b@host/x?host=/tmp", "postgresql://a:b@host/x?options=-c%20role=x", "postgresql://a:b#c@host/x", "postgresql://a:b@one,two/x"]) ok(problem(text) !== "", `refused: ${text || "(empty)"}`);
ok(!problem("postgresql://a:hunter2@host/x?bad=hunter2").includes("hunter2"), "problems never repeat the password");
ok(problem("postgresql://a:b@host/x", "not a certificate") !== "" && Boolean(settings("postgresql://a:b@host/x", "-----BEGIN CERTIFICATE-----\nabc\n-----END CERTIFICATE-----\n")?.certificate), "the certificate must look like one");
ok(!JSON.stringify(summarizeDatabase(supabase!)).includes("p@ss"), "the summary leaves the password out");

const kinds: [string, string][] = [["8.8.8.8", "public"], ["2606:4700::1111", "public"], ["10.1.2.3", "private"], ["127.0.0.1", "private"], ["192.168.1.5", "private"], ["::1", "private"], ["fd12::1", "private"], ["169.254.169.254", "forbidden"], ["::ffff:169.254.169.254", "forbidden"], ["::ffff:a9fe:a9fe", "forbidden"], ["::ffff:10.0.0.1", "private"], ["64:ff9b::a9fe:a9fe", "forbidden"], ["fd00:ec2::254", "forbidden"], ["fe80::1%eth0", "forbidden"], ["0.0.0.0", "forbidden"], ["::", "forbidden"], ["224.0.0.1", "forbidden"], ["host", "forbidden"]];
for (const [address, kind] of kinds) ok(addressKind(address) === kind, `${address} is ${kind}`);
ok(destinationProblem(["8.8.8.8"], { allowPrivate: false, encrypted: true }) === null, "the internet, encrypted: allowed");
ok(destinationProblem(["8.8.8.8"], { allowPrivate: true, encrypted: false }) !== null, "the internet, not encrypted: refused");
ok(destinationProblem(["8.8.8.8", "10.0.0.1"], { allowPrivate: false, encrypted: true }) !== null, "one private address among public ones: refused");
ok(destinationProblem(["127.0.0.1"], { allowPrivate: true, encrypted: false }) === null && destinationProblem(["169.254.169.254"], { allowPrivate: true, encrypted: false }) !== null, "a private install reaches its own network, never the metadata address");
ok(destinationProblem([], { allowPrivate: true, encrypted: true }) !== null, "no address: refused");

const secretError = Object.assign(new Error('password authentication failed for user "owner" at 10.0.0.1'), { code: "28P01" });
ok(connectionProblem(secretError).includes("refused") && !connectionProblem(secretError).includes("owner"), "a wrong password is explained without the server's words");
ok(connectionProblem({ code: "SELF_SIGNED_CERT_IN_CHAIN" }).includes("certificate") && connectionProblem(null).startsWith("Couldn't connect"), "certificate problems and unknown errors");

console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
