/*
 * Checks the colour rules of DESIGN.md on src/app/globals.css: both dark blocks
 * agree, text is readable in both themes, and green and red belong to profit
 * and loss alone.
 */
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

let pass = 0;
let fail = 0;
const ok = (condition: boolean, message: string) => {
  if (condition) pass++;
  else fail++;
  if (!condition) console.log("✗", message);
};

const stylesheet = readFileSync("src/app/globals.css", "utf8");
type Tokens = Record<string, string>;

/** The custom properties with a plain hex value in the first block after `selector`. */
function tokensAfter(selector: string): Tokens {
  const start = stylesheet.indexOf(selector);
  if (start < 0) throw new Error(`${selector} isn't in globals.css`);
  const block = stylesheet.slice(start + selector.length, stylesheet.indexOf("}", start));
  return Object.fromEntries([...block.matchAll(/--([\w-]+):\s*(#[0-9a-f]{6})\b/gi)].map((match) => [match[1], match[2].toLowerCase()]));
}

const light = tokensAfter(":root {");
const dark = tokensAfter(':root[data-theme="dark"] {');
const darkByDevice = tokensAfter(':root:not([data-theme="light"]) {');
ok(JSON.stringify(dark) === JSON.stringify(darkByDevice), "Night and Auto-on-a-dark-device use the same colours");
ok(dark.bg === "#000000" && light.bg === "#ffffff", "dark is pitch black, light is white");
ok(dark.ground === "#000000" && light.ground !== light.surface, "the page is pitch black at night, and white cards stand out from it by day");
ok(Object.keys(light).filter((name) => name !== "on-action" && !dark[name]).length === 0, `every light colour has a dark one: ${Object.keys(light).filter((name) => !dark[name])}`);

const channels = (hex: string) => [1, 3, 5].map((offset) => parseInt(hex.slice(offset, offset + 2), 16) / 255);
const luminance = (hex: string) => {
  const [red, green, blue] = channels(hex).map((value) => (value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4));
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
};
const contrast = (first: string, second: string) => {
  const [darker, lighter] = [luminance(first), luminance(second)].sort((left, right) => left - right);
  return (lighter + 0.05) / (darker + 0.05);
};

/** Text on background pairs that must reach WCAG AA (4.5:1). */
const TEXT_PAIRS = [
  ...["text", "ink-2", "mute", "strong", "warn", "bad", "gain", "loss"].flatMap((name) => ["bg", "ground", "surface", "surface-2"].map((background) => [name, background])),
  ["bg", "c-2"], ["bg", "c-3"], ["bg", "c-8"], ["bg", "text"], // coloured cards (.tint-*)
  ["on-action", "action"], ["on-soft", "accent-soft"], ["warn", "warn-soft"], ["gain", "gain-soft"], ["loss", "loss-soft"], ["bg", "bad"],
];
/** Marks that must stand out from a card (3:1). */
const MARK_PAIRS = ["accent", "field-line", "gain-line", "loss-line", "d-b", "d-equity", "d-debt", "d-gold", "d-stocks"].map((name) => [name, "surface"]);

/** Hue in degrees and saturation (0 to 1) of a colour. */
function hueOf(hex: string): { hue: number; saturation: number } {
  const [red, green, blue] = channels(hex);
  const highest = Math.max(red, green, blue);
  const range = highest - Math.min(red, green, blue);
  if (!range) return { hue: 0, saturation: 0 };
  const sector = highest === red ? ((green - blue) / range + 6) % 6 : highest === green ? (blue - red) / range + 2 : (red - green) / range + 4;
  return { hue: sector * 60, saturation: range / highest };
}
const isGreenOrRed = (hex: string) => {
  const { hue, saturation } = hueOf(hex);
  return saturation > 0.25 && ((hue > 70 && hue < 175) || hue > 340 || hue < 18);
};

for (const [theme, tokens] of Object.entries({ light, dark: { ...light, ...dark } })) {
  for (const [front, back] of TEXT_PAIRS) ok(contrast(tokens[front], tokens[back]) >= 4.5, `${theme}: --${front} on --${back} is ${contrast(tokens[front], tokens[back]).toFixed(2)}:1, needs 4.5`);
  for (const [front, back] of MARK_PAIRS) ok(contrast(tokens[front], tokens[back]) >= 3, `${theme}: --${front} on --${back} is ${contrast(tokens[front], tokens[back]).toFixed(2)}:1, needs 3`);
  for (const [name, hex] of Object.entries(tokens)) {
    const forProfitOrLoss = /^(gain|loss)/.test(name);
    if (name.endsWith("-soft") && forProfitOrLoss) continue; // pale tints: too grey to judge by hue
    ok(isGreenOrRed(hex) === forProfitOrLoss, `${theme}: --${name} ${hex} ${forProfitOrLoss ? "should be" : "is"} green or red`);
  }
}

/** Files that may hold colour values of their own: the app icon, the browser bar, Google's logo and the brokers' logos. */
const OWN_COLORS = ["src/app/apple-icon.tsx", "src/app/manifest.ts", "src/app/layout.tsx", "src/components/Theme.tsx", "src/components/landing/SignInButton.tsx", "src/components/brokers/BrokerLogo.tsx"];
const sourceFiles = (folder: string): string[] =>
  readdirSync(folder).flatMap((entry) => {
    const file = join(folder, entry);
    return statSync(file).isDirectory() ? sourceFiles(file) : /\.tsx?$/.test(file) ? [file] : [];
  });
for (const file of sourceFiles("src").filter((name) => !OWN_COLORS.includes(name))) {
  const values = readFileSync(file, "utf8").match(/["'`]#[0-9a-f]{6}["'`]/gi) ?? [];
  ok(values.length === 0, `${file} uses ${values.join(", ")}; use a token from globals.css so it works in both themes`);
}

console.log(`\n${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
