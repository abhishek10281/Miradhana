/*
 * Runs every unit test file (scripts/test-*.ts) one after another, so a new
 * test file is picked up without editing package.json, and a merge can't drop
 * one from a hand-kept list. Stops at the first failing file. `npm test` runs
 * this; pass names to run only some (`npm test -- budget alerts`).
 */
import { spawnSync } from "node:child_process";
import { readdirSync } from "node:fs";
import { join } from "node:path";

const scriptsFolder = join(process.cwd(), "scripts");
const wanted = process.argv.slice(2);
const testFiles = readdirSync(scriptsFolder)
  .filter((fileName) => /^test-.+\.ts$/.test(fileName))
  .filter((fileName) => !wanted.length || wanted.some((name) => fileName === `test-${name}.ts`))
  .sort();

if (!testFiles.length) {
  console.error(wanted.length ? `No test files match: ${wanted.join(", ")}` : "No test files found in scripts/");
  process.exit(1);
}

for (const fileName of testFiles) {
  console.log(`\n── ${fileName}`);
  const result = spawnSync(process.execPath, ["--import", "tsx", join(scriptsFolder, fileName)], { stdio: "inherit" });
  if (result.status !== 0) {
    console.error(`\n${fileName} failed.`);
    process.exit(result.status ?? 1);
  }
}
console.log(`\nAll ${testFiles.length} test files passed.`);
