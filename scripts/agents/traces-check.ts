/**
 * Checks what the build would ship with each server function on Vercel. Code
 * that opens a folder named by a setting makes Next's tracer take the whole
 * project, build cache included. Routes then grow too big to share a function,
 * and Vercel's free plan refuses a deployment with more than 12.
 *
 * Only installed packages, the build itself and the files listed in
 * next.config.ts (`outputFileTracingIncludes`) may be in a trace.
 *
 * Usage, after `npm run build`: npm run traces:check
 */
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";

const ALLOWED = [/^node_modules\//, /^\.next\/(?!cache\/|types\/|diagnostics\/)/, /^supabase\//, /^database\//, /^package\.json$/];
const root = process.cwd();
const server = join(root, ".next/server");

const traces = readdirSync(server, { recursive: true, encoding: "utf8" }).filter((name) => name.endsWith(".nft.json"));
if (!traces.length) {
  console.error("traces: no build found. Run `npm run build` first.");
  process.exit(1);
}

const extras = new Map<string, string>();
for (const trace of traces) {
  const file = join(server, trace);
  const { files } = JSON.parse(readFileSync(file, "utf8")) as { files: string[] };
  for (const traced of files) {
    const path = relative(root, resolve(dirname(file), traced));
    if (!ALLOWED.some((pattern) => pattern.test(path))) extras.set(path, trace);
  }
}

for (const [path, trace] of [...extras].slice(0, 20)) console.error(`  ${path} (in ${trace})`);
console.log(`traces: ${extras.size} file(s) that don't belong in a server function, in ${traces.length} traces`);
if (extras.size) {
  console.error("Exclude them in next.config.ts (outputFileTracingExcludes).");
  process.exit(1);
}
