"""
Sign-in check for the verify loop: starts the built app with Google sign-in
switched on (test values, never a real Google client) and walks through it at
desktop and phone width. The feature checks run without sign-in, so this is
the one place that proves a private install is private:

- a visitor lands on the sign-in page, and every API route asked answers 401;
- the button goes to Google with the right client, return address and scopes;
- the owner gets in, sees an empty portfolio (never the demo's made-up one),
  can reach a broker's Connect, and can sign out;
- a signed-in account that isn't invited gets no data;
- a half set up sign-in serves nothing at all;
- the demo, with no sign-in, opens as before and offers no Sign out.

Google's own page is never opened: its address is read and the request stopped,
and sessions are made with the app's own session format and the test secret.

Usage: python3 scripts/agents/sign_in_check.py <app port> <output folder>
"""

import asyncio
import os
import pathlib
import secrets
import signal
import subprocess
import sys
import time
import urllib.error
import urllib.parse
import urllib.request

from playwright.async_api import Browser, async_playwright

WIDTHS = {"desktop": 1440, "phone": 390}
OWNER = "owner@example.com"
STRANGER = "stranger@example.com"
CLIENT_ID = "sign-in-check.apps.googleusercontent.com"
PRIVATE_ROUTES = ["/api/me", "/api/portfolio", "/api/budget", "/api/brokers", "/api/account/export", "/api/setup"]
MAKE_SESSION = """
import { encode } from "next-auth/jwt";
const [email, secret] = process.argv.slice(1);
console.log(await encode({ token: { name: "Test Person", email }, secret, salt: "authjs.session-token" }));
"""


def start_app(port: str, settings: dict[str, str]) -> subprocess.Popen:
    """Start the built app with only these sign-in settings, in its own process group, and wait until it answers."""
    cleared = ("AUTH_", "SUPABASE_", "NEXT_PUBLIC_SUPABASE_", "MIRADHANA_")
    environment = {name: value for name, value in os.environ.items() if not name.startswith(cleared)}
    app = subprocess.Popen(["npx", "next", "start", "-p", port], env={**environment, **settings}, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, start_new_session=True)
    for _ in range(60):
        try:
            status_and_body(port, "/signin")
            return app
        except OSError:
            time.sleep(0.5)
    stop_app(app)
    raise SystemExit("The app didn't start (is it built?)")


def stop_app(app: subprocess.Popen) -> None:
    """Stop the app and the server process npx started."""
    os.killpg(app.pid, signal.SIGTERM)
    app.wait()


def status_and_body(port: str, path: str) -> tuple[int, str]:
    """GET a path as a visitor: the status and the text, errors included."""
    try:
        with urllib.request.urlopen(f"http://localhost:{port}{path}") as response:
            return response.status, response.read().decode()
    except urllib.error.HTTPError as error:
        return error.code, error.read().decode()


async def check_width(browser: Browser, port: str, secret: str, width_name: str, output: pathlib.Path) -> list[str]:
    """Walk through sign-in at one width; return the problems found."""
    base_url = f"http://localhost:{port}"
    problems: list[str] = []

    def problem(message: str) -> None:
        problems.append(f"{message} ({width_name})")

    async def signed_in_page(email: str):
        token = subprocess.run(["node", "--input-type=module", "-e", MAKE_SESSION, email, secret], capture_output=True, text=True, check=True).stdout.strip()
        context = await browser.new_context(viewport={"width": WIDTHS[width_name], "height": 900})
        await context.add_cookies([{"name": "authjs.session-token", "value": token, "url": base_url}])
        page = await context.new_page()
        page.on("pageerror", lambda error: problem(f"page error for {email}: {error}"))
        return page

    # A visitor
    context = await browser.new_context(viewport={"width": WIDTHS[width_name], "height": 900})
    page = await context.new_page()
    await page.goto(f"{base_url}/settings/brokers")
    if urllib.parse.urlparse(page.url).path != "/signin":
        problem(f"a visitor to Settings, Brokers got {page.url}, not the sign-in page")
    await page.screenshot(path=str(output / f"sign-in-{width_name}.png"))
    google_addresses: list[str] = []

    async def stop_at_google(route) -> None:
        google_addresses.append(route.request.url)
        await route.fulfill(body="Google")

    await page.route("https://accounts.google.com/**", stop_at_google)
    await page.locator(".lp-card").get_by_role("button", name="Continue with Google").click()
    await page.wait_for_url("https://accounts.google.com/**")
    query = urllib.parse.parse_qs(urllib.parse.urlparse(google_addresses[0]).query)
    if query.get("client_id") != [CLIENT_ID] or query.get("redirect_uri") != [f"{base_url}/api/auth/callback/google"]:
        problem(f"Google was asked with the wrong client or return address: {query}")
    if sorted(query.get("scope", [""])[0].split()) != ["email", "openid", "profile"]:
        problem(f"Google was asked for more than name and email: {query.get('scope')}")
    await context.close()

    # The owner
    page = await signed_in_page(OWNER)
    await page.goto(base_url)
    await page.get_by_text("Loading your portfolio").first.wait_for(state="hidden")
    await page.screenshot(path=str(output / f"sign-in-owner-{width_name}.png"))
    portfolio = await (await page.request.get(f"{base_url}/api/portfolio")).json()
    if portfolio.get("funds") != [] or portfolio.get("stocks") != []:
        problem("a newly signed-in owner sees holdings before connecting anything")
    await page.goto(f"{base_url}/settings/brokers")
    await page.get_by_text("Connect", exact=True).first.wait_for()
    # The phone keeps the account menu inside the More sheet.
    if width_name == "phone":
        await page.get_by_role("button", name="More").click()
    await page.locator(".acct-btn:visible").click()
    await page.get_by_role("menuitem", name="Sign out").wait_for()
    await page.screenshot(path=str(output / f"sign-in-account-menu-{width_name}.png"))
    await page.get_by_role("menuitem", name="Sign out").click()
    await page.wait_for_url(f"{base_url}/signin*")
    if (await page.request.get(f"{base_url}/api/me")).status != 401:
        problem("the owner's data still answers after signing out")
    await page.context.close()

    # Someone who isn't invited
    page = await signed_in_page(STRANGER)
    for route in PRIVATE_ROUTES:
        status = (await page.request.get(f"{base_url}{route}")).status
        if status not in (401, 403):
            problem(f"an account that isn't invited got {status} from {route}")
    await page.context.close()
    return problems


async def main(port: str, output_folder: str) -> int:
    """Run the whole check; return the number of problems."""
    output = pathlib.Path(output_folder)
    output.mkdir(parents=True, exist_ok=True)
    secret = secrets.token_urlsafe(33)
    google = {"AUTH_GOOGLE_ID": CLIENT_ID, "AUTH_GOOGLE_SECRET": "not-a-real-secret"}
    problems: list[str] = []

    app = start_app(port, {**google, "AUTH_SECRET": secret, "MIRADHANA_OWNER_EMAILS": OWNER})
    try:
        for route in PRIVATE_ROUTES:
            status, _ = status_and_body(port, route)
            if status != 401:
                problems.append(f"a visitor got {status} from {route}")
        async with async_playwright() as playwright:
            browser = await playwright.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH") or None)
            for found in await asyncio.gather(*(check_width(browser, port, secret, width_name, output) for width_name in WIDTHS)):
                problems += found
            await browser.close()
    finally:
        stop_app(app)

    app = start_app(port, google)
    try:
        for path in ["/", *PRIVATE_ROUTES]:
            status, body = status_and_body(port, path)
            if status != 503 or "AUTH_SECRET, MIRADHANA_OWNER_EMAILS" not in body:
                problems.append(f"with sign-in half set up, {path} answered {status}: {body[:80]}")
    finally:
        stop_app(app)

    app = start_app(port, {})
    try:
        async with async_playwright() as playwright:
            browser = await playwright.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH") or None)
            page = await browser.new_page(viewport={"width": WIDTHS["desktop"], "height": 900})
            await page.goto(f"http://localhost:{port}/")
            await page.locator(".acct-btn:visible").click()
            await page.get_by_text("you@example.com").first.wait_for()
            if await page.get_by_role("menuitem", name="Sign out").count():
                problems.append("the demo offers Sign out though it has no sign-in")
            await browser.close()
    finally:
        stop_app(app)

    for problem in problems:
        print(f"SIGN-IN: {problem}")
    print(f"sign-in: {len(problems)} problem(s); screenshots in {output}")
    return len(problems)


if __name__ == "__main__":
    if len(sys.argv) != 3:
        raise SystemExit(__doc__)
    sys.exit(1 if asyncio.run(main(*sys.argv[1:])) else 0)
