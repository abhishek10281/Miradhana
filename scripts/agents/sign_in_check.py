"""
Sign-in check for the verify loop: starts the built app with Google sign-in
switched on (test values, never a real Google client) and walks through it at
desktop and phone width. The feature checks run without sign-in, so this is
the one place that proves a private install is private:

- a visitor to any page lands on the landing page, whose buttons open the demo
  and Google, and every API route asked answers 401;
- Sign in asks Google with the right client, return address and scopes: in a
  pop-up on a desktop, which closes and takes the page behind it on, and in the
  same tab on a phone or when the browser blocks the pop-up;
- a refused account and the old /signin address end up on the landing page, and
  nobody is sent on to another site;
- the owner gets in, sees an empty portfolio (never the demo's made-up one),
  can reach a broker's Connect, and can sign out;
- a signed-in account that isn't invited gets no data;
- the landing page leads to the demo at /demo, which shows only made-up data
  from its own database, saves nothing, keeps brokers and owner pages shut, and
  ends when someone signs in; a signed-in person's session always wins over it;
- beside your own Postgres the demo never asks that database, and without
  sign-in that install is locked;
- a half set up sign-in serves nothing at all;
- an install with no sign-in opens as before and offers no Sign out.

Google's own page is never opened: its address is read and the request stopped,
and sessions are made with the app's own session format and the test secret.
The app looks up Google's addresses before it sends anyone there; google-addresses.mjs
answers that lookup, so the check needs no internet.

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
GOOGLE_ADDRESSES = pathlib.Path(__file__).resolve().with_name("google-addresses.mjs").as_uri()
PRIVATE_ROUTES = ["/api/me", "/api/portfolio", "/api/budget", "/api/brokers", "/api/account/export", "/api/setup", "/api/settings/database"]
MAKE_SESSION = """
import { encode } from "next-auth/jwt";
const [email, secret] = process.argv.slice(1);
console.log(await encode({ token: { name: "Test Person", email }, secret, salt: "authjs.session-token" }));
"""


def start_app(port: str, settings: dict[str, str]) -> subprocess.Popen:
    """Start the built app with only these sign-in settings, in its own process group, and wait until it answers."""
    cleared = ("AUTH_", "SUPABASE_", "NEXT_PUBLIC_SUPABASE_", "MIRADHANA_")
    environment = {name: value for name, value in os.environ.items() if not name.startswith(cleared)}
    environment["NODE_OPTIONS"] = f"{environment.get('NODE_OPTIONS', '')} --import={GOOGLE_ADDRESSES}".strip()
    app = subprocess.Popen(["npx", "next", "start", "-p", port], env={**environment, **settings}, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, start_new_session=True)
    for _ in range(60):
        try:
            status_and_body(port, "/")
            return app
        except OSError:
            time.sleep(0.5)
    stop_app(app)
    raise SystemExit("The app didn't start (is it built?)")


def stop_app(app: subprocess.Popen) -> None:
    """Stop the app and the server process npx started."""
    os.killpg(app.pid, signal.SIGTERM)
    app.wait()


def status_and_body(port: str, path: str, headers: dict[str, str] | None = None) -> tuple[int, str]:
    """GET a path as a visitor: the status and the text, errors included."""
    try:
        with urllib.request.urlopen(urllib.request.Request(f"http://localhost:{port}{path}", headers=headers or {})) as response:
            return response.status, response.read().decode()
    except urllib.error.HTTPError as error:
        return error.code, error.read().decode()


async def check_width(browser: Browser, port: str, secret: str, width_name: str, output: pathlib.Path) -> list[str]:
    """Walk through sign-in at one width; return the problems found."""
    base_url = f"http://localhost:{port}"
    problems: list[str] = []

    def problem(message: str) -> None:
        problems.append(f"{message} ({width_name})")

    def session_token(email: str) -> str:
        return subprocess.run(["node", "--input-type=module", "-e", MAKE_SESSION, email, secret], capture_output=True, text=True, check=True).stdout.strip()

    async def google_page(route) -> None:
        await route.fulfill(body="Google")

    def google_sends_back(address: str):
        """Stands in for Google's page and ends sign-in at this address of Miradhana."""

        async def answer(route) -> None:
            await route.fulfill(content_type="text/html", body=f"<script>location.replace('{base_url}{address}')</script>")

        return answer

    async def press_sign_in(visitor, google_answers, start="/settings/brokers"):
        """Open a page as a visitor and press Sign in, with `google_answers` in place of Google. Returns the addresses Google was asked for, and the pop-up if one opened."""
        asked: list[str] = []
        popups: list = []

        async def stop_at_google(route) -> None:
            asked.append(route.request.url)
            await google_answers(route)

        await visitor.context.route("https://accounts.google.com/**", stop_at_google)
        visitor.on("popup", popups.append)
        await visitor.goto(f"{base_url}{start}")
        await visitor.locator(".land-hero").get_by_role("button", name="Sign in with Google").click()
        for _ in range(100):
            if asked:
                break
            await visitor.wait_for_timeout(100)
        return asked, popups[0] if popups else None

    async def signed_in_page(email: str):
        context = await browser.new_context(viewport={"width": WIDTHS[width_name], "height": 900})
        await context.add_cookies([{"name": "authjs.session-token", "value": session_token(email), "url": base_url}])
        page = await context.new_page()
        page.on("pageerror", lambda error: problem(f"page error for {email}: {error}"))
        return page

    # A visitor
    context = await browser.new_context(viewport={"width": WIDTHS[width_name], "height": 900})
    page = await context.new_page()
    await page.goto(base_url)
    doors = [(await door.inner_text()).strip() for door in await page.locator(".land-hero .land-doors .btn").all()]
    if page.url != f"{base_url}/" or doors != ["See the demo", "Sign in with Google"]:
        problem(f"a visitor to / got {page.url} with the buttons {doors}, not the landing page with the demo and sign-in")
    await page.screenshot(path=str(output / f"landing-{width_name}.png"))
    await page.goto(f"{base_url}/settings/brokers")
    if page.url != f"{base_url}/?callbackUrl=%2Fsettings%2Fbrokers" or not await page.get_by_text("Sign in to open that page.").is_visible():
        problem(f"a visitor to Settings, Brokers got {page.url}, not the landing page asking them to sign in")
    await page.screenshot(path=str(output / f"sign-in-{width_name}.png"))
    for old, new in [("/welcome", "/"), ("/welcome?error=AccessDenied", "/?error=AccessDenied"), ("/overview", "/"), ("/signin", "/"), ("/signin?error=AccessDenied", "/?error=AccessDenied"), ("/signin?callbackUrl=//example.com", "/")]:
        await page.goto(f"{base_url}{old}")
        if page.url != f"{base_url}{new}":
            problem(f"a visitor to {old} got {page.url}, not {new}")
    google_addresses, popup = await press_sign_in(page, google_page)
    if bool(popup) != (width_name == "desktop"):
        problem(f"Sign in {'opened' if popup else 'did not open'} a pop-up")
    query = urllib.parse.parse_qs(urllib.parse.urlparse(google_addresses[0] if google_addresses else "").query)
    if query.get("client_id") != [CLIENT_ID] or query.get("redirect_uri") != [f"{base_url}/api/auth/callback/google"]:
        problem(f"Google was asked with the wrong client or return address: {query}")
    if sorted(query.get("scope", [""])[0].split()) != ["email", "openid", "profile"]:
        problem(f"Google was asked for more than name and email: {query.get('scope')}")
    if popup and not urllib.parse.urlparse(page.url).path == "/":
        problem(f"with the pop-up open, the page behind it moved to {page.url}")
    await context.close()

    # Turned away by the invite check: the reason shows on the landing page.
    context = await browser.new_context(viewport={"width": WIDTHS[width_name], "height": 900})
    page = await context.new_page()
    _, popup = await press_sign_in(page, google_sends_back("/signin/done?error=AccessDenied"))
    await page.get_by_text("hasn't been invited").wait_for()
    await page.screenshot(path=str(output / f"sign-in-refused-{width_name}.png"))
    await page.wait_for_timeout(1000)
    if popup and not popup.is_closed():
        problem("the pop-up stays open after a refused sign-in")
    await context.close()

    if width_name == "desktop":
        # Let in: the pop-up closes and the page behind it goes where the visitor was heading.
        context = await browser.new_context(viewport={"width": WIDTHS[width_name], "height": 900})
        page = await context.new_page()

        async def google_lets_in(route) -> None:
            await context.add_cookies([{"name": "authjs.session-token", "value": session_token(OWNER), "url": base_url}])
            await google_sends_back("/signin/done")(route)

        _, popup = await press_sign_in(page, google_lets_in)
        await page.wait_for_url(f"{base_url}/settings/brokers")
        await page.wait_for_timeout(1000)
        if not popup or not popup.is_closed():
            problem("the pop-up stays open after signing in")
        await context.close()

        # The browser blocks the pop-up: Google opens in the same tab.
        context = await browser.new_context(viewport={"width": WIDTHS[width_name], "height": 900})
        await context.add_init_script("window.open = () => null")
        page = await context.new_page()
        await press_sign_in(page, google_page)
        await page.wait_for_url("https://accounts.google.com/**")
        await context.close()

    # The owner: the main address stays the landing page, with a button into the app.
    page = await signed_in_page(OWNER)
    await page.goto(base_url)
    doors = [(await door.inner_text()).strip() for door in await page.locator(".land-hero .land-doors .btn").all()]
    if page.url != f"{base_url}/" or doors != ["Open Miradhana"]:
        problem(f"signed in, / opened {page.url} with the buttons {doors}, not the landing page with Open Miradhana")
    await page.screenshot(path=str(output / f"landing-signed-in-{width_name}.png"))
    await page.locator(".land-hero").get_by_role("link", name="Open Miradhana").click()
    await page.wait_for_url(f"{base_url}/overview")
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
    await page.wait_for_url(f"{base_url}/")
    if (await page.request.get(f"{base_url}/api/me")).status != 401:
        problem("the owner's data still answers after signing out")
    await page.context.close()

    # A visitor to the demo
    context = await browser.new_context(viewport={"width": WIDTHS[width_name], "height": 900})
    page = await context.new_page()
    page.on("pageerror", lambda error: problem(f"page error in the demo: {error}"))
    await page.goto(base_url)
    await page.get_by_role("link", name="See the demo").first.click()
    await page.get_by_text("Every number here is made up").wait_for()
    await page.get_by_text("Loading your portfolio").first.wait_for(state="hidden")
    if page.url != f"{base_url}/demo/overview":
        problem(f"See the demo opened {page.url}, not /demo/overview")
    await page.screenshot(path=str(output / f"sign-in-demo-{width_name}.png"))
    # Every link in the demo stays in the demo, on every page it leads to.
    to_visit, visited = ["/demo/overview"], set()
    while to_visit:
        path = to_visit.pop()
        visited.add(path)
        await page.goto(f"{base_url}{path}")
        await page.get_by_text("Every number here is made up").wait_for()
        await page.wait_for_timeout(500)
        links = await page.eval_on_selector_all("main a[href^='/'], nav a[href^='/'], .more-sheet a[href^='/']", "links => links.filter(link => !link.closest('.demobar') && !link.hasAttribute('download')).map(link => link.getAttribute('href'))")
        for link in links:
            if not link.startswith("/demo/"):
                problem(f"{path} in the demo links to {link}")
            elif (target := urllib.parse.urlparse(link).path) not in visited and target not in to_visit:
                to_visit.append(target)
    if len(visited) < 8:
        problem(f"the demo's links lead to only {sorted(visited)}")
    await page.goto(f"{base_url}/demo/overview")
    menu = page.locator("nav.tabbar" if width_name == "phone" else "nav.side")
    await menu.get_by_role("link", name="Plan").click()
    await page.wait_for_url(f"{base_url}/demo/plan")
    await page.reload()
    if await menu.locator("[aria-current=page]").inner_text() != "Plan":
        problem("the demo's menu doesn't mark the open page")
    # The main address is still the landing page, and the app's own addresses still ask for sign-in.
    for address, wanted in [("/", "/"), ("/plan", "/?callbackUrl=%2Fplan"), ("/demo", "/demo/overview"), ("/demo/setup", "/demo/overview"), ("/demo/api/me", "/demo/overview")]:
        visitor = await context.new_page()
        await visitor.goto(f"{base_url}{address}")
        if visitor.url != f"{base_url}{wanted}":
            problem(f"after opening the demo, {address} opened {visitor.url}, not {wanted}")
        await visitor.close()
    me = await (await page.request.get(f"{base_url}/api/me")).json()
    if me["access"] != "demo" or me["owner"] or me["email"] != "demo@example.com" or me["dataSources"] != ["demo"]:
        problem(f"the demo visitor is {me}")
    demo_portfolio = await (await page.request.get(f"{base_url}/api/portfolio")).json()
    if not any("DEMO" in fund["id"] for fund in demo_portfolio.get("funds", [])):
        problem(f"the demo shows no made-up portfolio")
    if demo_portfolio.get("madeUp"):
        problem("the demo says its portfolio will be replaced (madeUp), but a visitor can't save anything")
    for method, route in [("PUT", "/api/state"), ("POST", "/api/budget/items"), ("POST", "/api/brokers/upload"), ("POST", "/api/members"), ("DELETE", "/api/account"), ("DELETE", "/api/brokers?id=zerodha-mcp"), ("PUT", "/api/settings/database"), ("DELETE", "/api/settings/database"), ("POST", "/api/settings/database/test"), ("POST", "/api/settings/encryption"), ("POST", "/demo/plan")]:
        status = (await page.request.fetch(f"{base_url}{route}", method=method, data={})).status
        if status != 403:
            problem(f"{method} {route} in the demo answered {status}, not 403")
    for route in ["/api/setup", "/api/settings/database", "/api/settings/encryption", "/api/kite-mcp/login", "/api/kite/login", "/api/brokers/groww/login", "/api/brokers/indmoney/login", "/api/brokers/upstox/login"]:
        status = (await page.request.get(f"{base_url}{route}", max_redirects=0)).status
        if status != 404:
            problem(f"{route} in the demo answered {status}, not 404")
    status = (await page.request.get(f"{base_url}/api/members")).status
    if status != 403:
        problem(f"/api/members in the demo answered {status}, not 403")
    await page.goto(f"{base_url}/demo/settings/account")
    await page.get_by_text("Every number here is made up").wait_for()
    await page.wait_for_timeout(1000)
    await page.screenshot(path=str(output / f"sign-in-demo-account-{width_name}.png"), full_page=True)
    await page.get_by_role("note").get_by_role("link", name="Sign in").click()
    await page.wait_for_url(f"{base_url}/")
    await press_sign_in(page, google_page, "/")
    if any(cookie["name"] == "miradhana-demo" for cookie in await context.cookies(base_url)):
        problem("signing in doesn't leave the demo")
    await context.close()

    # The owner with a demo cookie and a forged demo header still gets their own data, and /demo asks them to sign out.
    page = await signed_in_page(OWNER)
    await page.context.add_cookies([{"name": "miradhana-demo", "value": "1", "url": base_url}])
    me = await (await page.request.get(f"{base_url}/api/me", headers={"x-miradhana-demo": "1"})).json()
    if me.get("email") != OWNER or me.get("access") != "google":
        problem(f"a demo cookie or header changed who the owner is: {me}")
    # Only opening a page renews the session, so an answer still on its way can't undo a sign-out.
    for accept, renews in [("text/html", True), ("*/*", False)]:
        answer = await page.request.get(f"{base_url}/plan", headers={"accept": accept})
        cookies = [header["value"] for header in answer.headers_array if header["name"].lower() == "set-cookie"]
        if any(cookie.startswith("authjs.session-token=") for cookie in cookies) != renews:
            problem(f"a request accepting {accept} {'did not renew' if renews else 'renewed'} the session")
    await page.goto(f"{base_url}/demo/overview")
    await page.get_by_role("button", name="Sign out and see the demo").wait_for()
    await page.screenshot(path=str(output / f"sign-in-demo-signed-in-{width_name}.png"))
    await page.get_by_role("button", name="Sign out and see the demo").click()
    await page.wait_for_url(f"{base_url}/demo/overview")
    await page.get_by_text("Every number here is made up").wait_for()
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
            for headers in ({}, {"x-miradhana-demo": "1"}):
                status, _ = status_and_body(port, route, headers)
                if status != 401:
                    problems.append(f"a visitor got {status} from {route} with headers {headers}")
        async with async_playwright() as playwright:
            browser = await playwright.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH") or None)
            for found in await asyncio.gather(*(check_width(browser, port, secret, width_name, output) for width_name in WIDTHS)):
                problems += found
            await browser.close()
    finally:
        stop_app(app)

    # With the demo off, /demo and its cookie lead nowhere.
    app = start_app(port, {**google, "AUTH_SECRET": secret, "MIRADHANA_OWNER_EMAILS": OWNER, "MIRADHANA_DATA_SOURCES": "manual"})
    try:
        status, _ = status_and_body(port, "/api/me", {"Cookie": "miradhana-demo=1"})
        if status != 401:
            problems.append(f"with the demo off, its cookie still answered {status}")
        _, body = status_and_body(port, "/demo")
        if "Sign in with Google" not in body or "See the demo" in body:
            problems.append("with the demo off, /demo doesn't lead to a landing page with sign-in and no demo")
    finally:
        stop_app(app)

    # Your own Postgres, here one that can't be reached: the demo still answers, so it never asks that database.
    own_postgres = {"MIRADHANA_DATABASE_URL": "postgresql://nobody@127.0.0.1:9/nothing?sslmode=disable"}
    app = start_app(port, {**google, **own_postgres, "AUTH_SECRET": secret, "MIRADHANA_OWNER_EMAILS": OWNER})
    try:
        status, body = status_and_body(port, "/api/portfolio", {"Cookie": "miradhana-demo=1"})
        if status != 200 or "DEMO" not in body:
            problems.append(f"beside your own Postgres the demo answered {status}: {body[:80]}")
    finally:
        stop_app(app)

    # Without sign-in, that same database keeps the app locked.
    app = start_app(port, own_postgres)
    try:
        for path in ["/", "/demo", *PRIVATE_ROUTES]:
            status, _ = status_and_body(port, path)
            if status != 503:
                problems.append(f"your own Postgres with no sign-in: {path} answered {status}, not 503")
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

    # The public demo (made-up data only, no sign-in): the landing page at / and the app under /demo.
    app = start_app(port, {"MIRADHANA_DATA_SOURCES": "demo"})
    try:
        async with async_playwright() as playwright:
            browser = await playwright.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH") or None)
            page = await browser.new_page(viewport={"width": WIDTHS["desktop"], "height": 900})
            await page.goto(f"http://localhost:{port}/")
            if urllib.parse.urlparse(page.url).path != "/" or await page.get_by_role("button", name="Sign in").count():
                problems.append(f"the public demo opened {page.url}, not the landing page without Sign in")
            await page.get_by_role("link", name="See the demo").first.click()
            await page.locator(".acct-btn:visible").wait_for()
            for path, wanted in [(None, "/demo/overview"), ("/plan?tab=sips", "/demo/plan"), ("/", "/")]:
                if path:
                    await page.goto(f"http://localhost:{port}{path}")
                if urllib.parse.urlparse(page.url).path != wanted:
                    problems.append(f"in the public demo, {path or 'See the demo'} opened {page.url}, not {wanted}")
            await browser.close()
    finally:
        stop_app(app)

    app = start_app(port, {})
    try:
        async with async_playwright() as playwright:
            browser = await playwright.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH") or None)
            page = await browser.new_page(viewport={"width": WIDTHS["desktop"], "height": 900})
            await page.goto(f"http://localhost:{port}/demo/plan")
            if urllib.parse.urlparse(page.url).path != "/plan":
                problems.append(f"an install with its own data opened {page.url} for /demo/plan, not /plan")
            await page.goto(f"http://localhost:{port}/overview")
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
