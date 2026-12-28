/**
 * A broker's sign-in in a pop-up: the addresses it uses and what it reports
 * back. The sign-in itself is the same as in the same tab (`/api/brokers/*`,
 * `/api/kite-mcp/*`, `/api/kite/*`); only the page it ends on differs. Pure;
 * tested in scripts/test-broker-sign-in.ts.
 */

/** Where a broker's sign-in ends inside the pop-up: tells the page that opened it, then closes. */
export const BROKER_SIGN_IN_DONE_PATH = "/settings/brokers/done";

/** The browser channel on which the pop-up tells that page how the sign-in went. */
export const BROKER_SIGN_IN_CHANNEL = "miradhana-broker-sign-in";

/** A sign-in's address for the pop-up: the same one, ending on the page that closes it. */
export function popupSignInAddress(address: string): string {
  const [path, query] = address.split("?");
  const params = new URLSearchParams(query);
  params.set("next", BROKER_SIGN_IN_DONE_PATH);
  return `${path}?${params}`;
}

/** `path` with how the sign-in went (`?broker=connected&which=upstox`, `?kite=cancelled`), as the same tab would have come back. Anything else in `query` is dropped. */
export function afterBrokerSignIn(path: string, query: string): string {
  const came = new URLSearchParams(query);
  const kept = new URLSearchParams();
  for (const name of ["kite", "broker", "which"]) {
    const value = came.get(name);
    if (value && /^[a-z-]+$/.test(value)) kept.set(name, value);
  }
  return kept.size ? `${path}?${kept}` : path;
}
