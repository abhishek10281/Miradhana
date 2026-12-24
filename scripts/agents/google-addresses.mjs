/**
 * Loaded into the app by sign_in_check.py (`node --import`), never by the app
 * itself: answers Google's published sign-in addresses from here, so the check
 * needs no internet. Any other request to Google fails, because the check must
 * never reach the real one.
 */
const GOOGLE = "https://accounts.google.com";

/** The parts of Google's address document that Auth.js reads. */
const ADDRESSES = {
  issuer: GOOGLE,
  authorization_endpoint: `${GOOGLE}/o/oauth2/v2/auth`,
  token_endpoint: "https://oauth2.googleapis.com/token",
  userinfo_endpoint: "https://openidconnect.googleapis.com/v1/userinfo",
  jwks_uri: "https://www.googleapis.com/oauth2/v3/certs",
  code_challenge_methods_supported: ["plain", "S256"],
};

const realFetch = globalThis.fetch;

globalThis.fetch = async (input, init) => {
  const address = new URL(input instanceof Request ? input.url : input, "http://localhost");
  if (address.href === `${GOOGLE}/.well-known/openid-configuration`) return Response.json(ADDRESSES);
  if (/(^|\.)(google|googleapis)\.com$/.test(address.hostname)) throw new Error(`The sign-in check must not reach ${address.hostname}`);
  return realFetch(input, init);
};
