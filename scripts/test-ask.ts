/* Unit tests for the ask box: src/lib/ask.ts. */
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { askTargets, findTargets } from "../src/lib/ask";
import { MODULES } from "../src/lib/modules";

let pass = 0;
let fail = 0;
const ok = (condition: boolean, message: string) => {
  if (condition) pass++;
  else fail++;
  console.log(condition ? "✓" : "✗", message);
};

const funds = [{ id: "F1", name: "Sunrise Flexi Cap Fund" }];
const stocks = [{ id: "INFY", name: "INFY" }];
const all = askTargets(MODULES, funds, stocks);
const labels = (query: string) => findTargets(all, query).map((target) => target.label);

ok(labels("")[0] === "What SIP do I need?" && labels("").length === 7, "nothing typed: the common questions");
ok(labels("infy")[0] === "INFY", "a stock by its symbol");
ok(labels("flexi SUNRISE")[0] === "Sunrise Flexi Cap Fund", "a fund by words in any order and case");
ok(labels("tax")[0] === "Tax", "a name that starts with the words comes before one that only has them");
ok(labels("xirr").includes("What are my returns?"), "found by a keyword that isn't in the label");
ok(labels("zerodha").join() === "Connect a broker", "settings are found too");
ok(labels("purple elephant").length === 0, "no fit gives nothing");

const planOnly = askTargets(MODULES.filter((definition) => definition.key === "plan"), funds, stocks);
ok(planOnly.every((target) => target.href.startsWith("/plan") || target.href.startsWith("/settings")), "sections that are off or hidden, and holdings shown there, are left out");

const sourceFiles = (folder: string): string[] =>
  readdirSync(folder).flatMap((entry) => {
    const file = join(folder, entry);
    return statSync(file).isDirectory() ? sourceFiles(file) : file.endsWith(".tsx") ? [file] : [];
  });
const source = sourceFiles("src").map((file) => readFileSync(file, "utf8")).join("\n");
const missing = all.map((target) => target.href.split("#")[1]).filter((anchor) => anchor && !source.includes(`id="${anchor}"`));
ok(missing.length === 0, `every #anchor exists in the app${missing.length ? `; missing ${missing.join(", ")}` : ""}`);

console.log(`\n${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
