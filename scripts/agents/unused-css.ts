/**
 * Finds class names defined in src/app/globals.css that no source file uses,
 * so the agent loop and CI clear out styles a change left behind (knip does
 * the same for TypeScript files, exports and dependencies).
 *
 *   npx tsx scripts/agents/unused-css.ts         list unused classes, exit 1 if any
 *
 * A class counts as used when its name appears as a whole word (letters,
 * digits, `-` and `_` not on either side) in a string or template literal
 * under src/ (comments don't count), which covers className strings and conditional classes such as
 * `fig${lead ? " lead" : ""}`, or when a template literal builds it (see
 * {@link builtDynamically}). Classes that only third-party markup uses go in
 * ALLOWED_UNUSED with a reason.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

const STYLESHEET = "src/app/globals.css";
const SOURCE_FOLDER = "src";
const SOURCE_EXTENSIONS = [".ts", ".tsx", ".js", ".jsx", ".mdx"];

/** Classes that markup outside our source adds (libraries, the browser), with why they stay. */
const ALLOWED_UNUSED: Record<string, string> = {};

/** Every file under a folder, recursively. */
function filesUnder(folder: string): string[] {
  return readdirSync(folder).flatMap((entry) => {
    const path = join(folder, entry);
    return statSync(path).isDirectory() ? filesUnder(path) : [path];
  });
}

/** Class names defined in a stylesheet, from its selectors (comments and declarations left out). */
function classesIn(stylesheet: string): string[] {
  const withoutComments = stylesheet.replace(/\/\*[\s\S]*?\*\//g, "");
  const withoutDeclarations = withoutComments.replace(/\{[^{}]*\}/g, "{}");
  const classNames = new Set<string>();
  for (const match of withoutDeclarations.matchAll(/\.(-?[_a-zA-Z][\w-]*)/g)) classNames.add(match[1]);
  return [...classNames].sort();
}

const stylesheetText = readFileSync(STYLESHEET, "utf8");
/** The contents of every string and template literal in a source file, where class names live; comments and prose in code don't count. */
function stringLiterals(source: string): string {
  const withoutComments = source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'`])\/\/[^\n]*/g, "$1");
  return [...withoutComments.matchAll(/"((?:[^"\\\n]|\\.)*)"|'((?:[^'\\\n]|\\.)*)'|`((?:[^`\\]|\\.)*)`/g)].map((match) => match[1] ?? match[2] ?? match[3] ?? "").join("\n");
}

const sourceText = filesUnder(SOURCE_FOLDER)
  .filter((path) => SOURCE_EXTENSIONS.some((extension) => path.endsWith(extension)))
  .map((path) => stringLiterals(readFileSync(path, "utf8")))
  .join("\n");

/**
 * Prefixes of class names built in template literals, such as `lp-float-` from
 * `lp-float-${pillarKey}` or `m` from `m${mood}`. A class matches a prefix of 3
 * or more characters followed by anything, or a shorter one followed by digits
 * only (so `m${mood}` covers `.m1` to `.m5` but not every class starting with m).
 */
const dynamicPrefixes = [...new Set([...sourceText.matchAll(/(?<![\w-])([a-zA-Z][\w-]*)\$\{/g)].map((match) => match[1]))];
const builtDynamically = (className: string) =>
  dynamicPrefixes.some((prefix) => className.startsWith(prefix) && className.length > prefix.length && (prefix.length >= 3 || /^\d+$/.test(className.slice(prefix.length))));

const unused = classesIn(stylesheetText).filter((className) => {
  if (ALLOWED_UNUSED[className] || builtDynamically(className)) return false;
  const escaped = className.replace(/[-]/g, "\\-");
  return !new RegExp(`(?<![\\w-])${escaped}(?![\\w-])`).test(sourceText);
});

if (unused.length) {
  console.error(`Unused CSS classes in ${STYLESHEET} (remove them, or list them in ALLOWED_UNUSED with a reason):`);
  for (const className of unused) console.error(`  .${className}`);
  process.exit(1);
}
console.log(`No unused CSS classes in ${STYLESHEET}.`);
