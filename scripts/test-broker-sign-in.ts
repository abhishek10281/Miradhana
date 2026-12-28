/* Unit tests for src/lib/brokerSignIn.ts: a broker's sign-in in a pop-up. Run: npm test -- broker-sign-in */
import { BROKER_SIGN_IN_DONE_PATH, afterBrokerSignIn, popupSignInAddress } from "../src/lib/brokerSignIn";
import { signInPath } from "../src/lib/brokers";
import { isOutsideApp } from "../src/lib/landing";

let pass = 0;
let fail = 0;
const ok = (condition: boolean, message: string) => {
  if (condition) pass++;
  else fail++;
  console.log(condition ? "✓" : "✗", message);
};

const done = encodeURIComponent(BROKER_SIGN_IN_DONE_PATH);
ok(popupSignInAddress(signInPath({ id: "upstox", broker: "upstox" })) === `/api/brokers/upstox/login?next=${done}` && popupSignInAddress(signInPath({ id: "zerodha-mcp", broker: "zerodha" })) === `/api/kite-mcp/login?next=${done}`, "popupSignInAddress: the same sign-in, ending on the page that closes the pop-up");
ok(/^\/(?!\/)[\w\-/]*$/.test(BROKER_SIGN_IN_DONE_PATH), "the page that closes the pop-up is an address the sign-in routes return to");
ok(isOutsideApp(BROKER_SIGN_IN_DONE_PATH) && !isOutsideApp("/settings/brokers"), "that page has no menu and loads nobody's data");
ok(afterBrokerSignIn("/settings/brokers", "?broker=connected&which=upstox") === "/settings/brokers?broker=connected&which=upstox" && afterBrokerSignIn("/overview", "?kite=cancelled") === "/overview?kite=cancelled", "afterBrokerSignIn: the outcome, as the same tab would have come back");
ok(afterBrokerSignIn("/settings/brokers", "?broker=<b>&next=//example.com") === "/settings/brokers" && afterBrokerSignIn("/overview", "") === "/overview", "afterBrokerSignIn: anything that isn't an outcome is dropped");

console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
