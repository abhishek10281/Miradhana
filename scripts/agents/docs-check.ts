/**
 * Documentation check for the verify loop and CI: the docs describe what the
 * code has.
 *
 * - Every API route in src/app/api/ is named in docs/reference/api.md.
 * - Documents sit in a folder of docs/, not loose beside docs/README.md.
 * - Every feature design record in docs/specs/ is listed in docs/README.md and
 *   has the sections of docs/specs/TEMPLATE.md.
 * - With `--changed <base>`: a change to features (src/components, src/lib,
 *   pages or routes) also changes a design record, docs/planning/features.md or
 *   DESIGN.md, so documentation keeps up with every feature.
 *
 * Usage: tsx scripts/agents/docs-check.ts [--changed origin/main]
 */
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";

const root = process.cwd();
const problems: string[] = [];

/** Every route.ts under a folder, as file paths. */
function routeFiles(folder: string): string[] {
  return readdirSync(folder, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(folder, entry.name);
    if (entry.isDirectory()) return routeFiles(full);
    return entry.name === "route.ts" ? [full] : [];
  });
}

/** `/api/brokers/[broker]/login` for src/app/api/brokers/[broker]/login/route.ts. */
const routePath = (file: string) => "/" + path.relative(path.join(root, "src/app"), path.dirname(file)).split(path.sep).join("/");

/** The ways docs/reference/api.md may write a dynamic segment: [broker], <broker> or :broker. */
const spellings = (route: string) => [route, route.replace(/\[([^\]]+)\]/g, "<$1>"), route.replace(/\[([^\]]+)\]/g, ":$1")];

const apiDoc = readFileSync(path.join(root, "docs/reference/api.md"), "utf8");
for (const file of routeFiles(path.join(root, "src/app/api"))) {
  const route = routePath(file);
  if (route.startsWith("/api/auth/")) continue; // Auth.js's own routes, described in docs/reference/architecture.md
  if (!spellings(route).some((spelling) => new RegExp(`${spelling.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\\w/-])`).test(apiDoc))) {
    problems.push(`${route} (${path.relative(root, file)}) isn't described in docs/reference/api.md`);
  }
}

const specFolder = path.join(root, "docs/specs");
const template = readFileSync(path.join(specFolder, "TEMPLATE.md"), "utf8");
const requiredSections = [...template.matchAll(/^## (.+)$/gm)].map((match) => match[1].trim());
const docsIndex = readFileSync(path.join(root, "docs/README.md"), "utf8");
for (const file of readdirSync(specFolder).filter((name) => name.endsWith(".md") && name !== "TEMPLATE.md")) {
  const text = readFileSync(path.join(specFolder, file), "utf8");
  if (!docsIndex.includes(`specs/${file}`)) problems.push(`docs/specs/${file} isn't listed in docs/README.md`);
  for (const section of requiredSections) {
    if (!new RegExp(`^## ${section.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*$`, "m").test(text)) problems.push(`docs/specs/${file} has no "## ${section}" section (see docs/specs/TEMPLATE.md)`);
  }
}

const changedFlag = process.argv.indexOf("--changed");
if (changedFlag > -1) {
  const base = process.argv[changedFlag + 1] ?? "origin/main";
  let changed: string[] = [];
  try {
    changed = execFileSync("git", ["diff", "--name-only", `${base}...HEAD`], { encoding: "utf8" }).split("\n").filter(Boolean);
  } catch {
    problems.push(`couldn't compare with ${base}; fetch it first (git fetch origin main)`);
  }
  const featureCode = changed.filter((file) => /^src\/(components|lib|app)\//.test(file) && !/^src\/app\/globals\.css$/.test(file));
  const featureDocs = changed.filter((file) => /^docs\/specs\/.+\.md$/.test(file) || file === "docs/planning/features.md" || file === "DESIGN.md");
  if (featureCode.length && !featureDocs.length) {
    problems.push(`this branch changes features (${featureCode.slice(0, 3).join(", ")}${featureCode.length > 3 ? ", …" : ""}) but no design record (docs/specs/), docs/planning/features.md or DESIGN.md`);
  }
}

/** The only documents that sit directly in docs/; the rest go in a folder (see docs/README.md, "Folders"). */
const TOP_LEVEL_DOCS = ["README.md", "self-hosting.md"];
for (const name of readdirSync(path.join(root, "docs")).filter((entry) => entry.endsWith(".md") && !TOP_LEVEL_DOCS.includes(entry))) {
  problems.push(`docs/${name} is loose in docs/; move it into a folder (see "Folders" in docs/README.md)`);
}

if (!existsSync(path.join(root, "docs/database/schema.md"))) problems.push("docs/database/schema.md is missing; run npm run docs:schema");

for (const problem of problems) console.log(`DOCS: ${problem}`);
console.log(`docs: ${problems.length} problem(s)`);
process.exit(problems.length ? 1 : 0);
