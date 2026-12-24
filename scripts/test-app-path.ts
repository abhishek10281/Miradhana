/** Tests for the app's and the demo's addresses (src/lib/appPath.ts). */
import { DEMO_PATH, HOME_PATH, inDemo, isDemoPage, withoutDemo } from "../src/lib/appPath";

let failed = 0;
/** Prints one assertion and counts it when it fails. */
const ok = (condition: boolean, label: string) => {
  console.log(`${condition ? "ok  " : "FAIL"} ${label}`);
  if (!condition) failed++;
};

ok(inDemo(HOME_PATH) === "/demo/overview", "inDemo: the demo starts at /demo/overview");
ok(inDemo("/plan?tab=sips#goal") === "/demo/plan?tab=sips#goal", "inDemo: keeps the tab and the section");
ok(isDemoPage("/demo/plan") && !isDemoPage(DEMO_PATH) && !isDemoPage("/plan") && !isDemoPage("/demographics"), "isDemoPage: only addresses under /demo");
ok(withoutDemo("/demo/settings/brokers") === "/settings/brokers" && withoutDemo("/plan") === "/plan" && withoutDemo(DEMO_PATH) === DEMO_PATH, "withoutDemo: the plain address of a demo page, anything else unchanged");

process.exit(failed ? 1 : 0);
