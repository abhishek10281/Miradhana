"""
Invited people and their own databases, against a real database server: starts
the built app with Google sign-in on (test values), and checks that

- the owner's invitation is ready to send, and the invited person can sign in;
- until they connect a database, pages say so and nothing can be read or saved;
- two people connect two databases in Settings, and each one's data goes to
  their own and nowhere else, a forged header or not, a sync token included;
- the owner's data stays in the install's database;
- no answer shows a password, and a key change can be finished;
- a database on someone's own computer is refused with what to do instead;
- deleting the account empties that person's database, and removing an invite
  shuts them out but leaves their data.

Needs `npm run build` first and a user that may create databases. It makes its
own two databases and drops them at the end.

Usage: CHECK_DATABASE_URL=mysql://root:password@localhost:3306/ \
         python3 scripts/agents/people_check.py <app port> <output folder>
CHECK_DATABASE_CA holds the server's certificate when it uses TLS (MySQL always does).
"""

import asyncio
import base64
import json
import os
import pathlib
import secrets
import subprocess
import sys
import tempfile
import urllib.parse

from playwright.async_api import async_playwright

from sign_in_check import CLIENT_ID, MAKE_SESSION, OWNER, WIDTHS, start_app, stop_app

FIRST = "first@example.com"
SECOND = "second@example.com"
RUN_SQL = """
import mysql from "mysql2/promise";
import postgres from "postgres";
const [address, certificate, ...statements] = process.argv.slice(1);
const url = new URL(address);
const answers = [];
if (url.protocol.startsWith("postgres")) {
  const sql = postgres(address, { max: 1, onnotice: () => {} });
  for (const statement of statements) answers.push([...(await sql.unsafe(statement))]);
  await sql.end();
} else {
  const connection = await mysql.createConnection({ host: url.hostname, port: Number(url.port || 3306), user: url.username, password: url.password, database: url.pathname.slice(1) || undefined, ssl: certificate ? { ca: certificate, verifyIdentity: true } : undefined, allowPublicKeyRetrieval: true });
  for (const statement of statements) answers.push((await connection.query(statement))[0]);
  await connection.end();
}
console.log(JSON.stringify(answers));
"""

SERVER = os.environ.get("CHECK_DATABASE_URL", "")
CERTIFICATE = os.environ.get("CHECK_DATABASE_CA", "")
ON_POSTGRES = SERVER.startswith("postgres")


def run_sql(address: str, *statements: str) -> list:
    """Run statements on a database directly, not through Miradhana; the rows of each."""
    done = subprocess.run(["node", "--input-type=module", "-e", RUN_SQL, address, CERTIFICATE, *statements], capture_output=True, text=True)
    if done.returncode:
        raise SystemExit(f"The check's own query failed: {done.stderr[-600:]}")
    return json.loads(done.stdout)


class PersonalDatabase:
    """One empty database with its own user, as a person would get from a provider."""

    def __init__(self) -> None:
        self.name = f"miradhana_person_{secrets.token_hex(4)}"
        self.password = secrets.token_hex(12)
        server = urllib.parse.urlsplit(SERVER)
        self.address = server._replace(netloc=f"{self.name}:{self.password}@{server.hostname}:{server.port or (5432 if ON_POSTGRES else 3306)}", path=f"/{self.name}", query="" if CERTIFICATE else "sslmode=disable").geturl()

    def create(self) -> None:
        """Make the database and its user."""
        if ON_POSTGRES:
            run_sql(SERVER, f"create role {self.name} login createrole password '{self.password}'", f"create database {self.name} owner {self.name}")
        else:
            run_sql(SERVER, f"create database {self.name}", f"create user '{self.name}'@'%' identified by '{self.password}'", f"grant all on {self.name}.* to '{self.name}'@'%'")

    def drop(self) -> None:
        """Remove the database and its user."""
        if ON_POSTGRES:
            run_sql(SERVER, f"drop database if exists {self.name} with (force)", f"drop role if exists {self.name}")
        else:
            run_sql(SERVER, f"drop database if exists {self.name}", f"drop user if exists '{self.name}'@'%'")

    def query(self, statement: str) -> list:
        """The rows a statement gives in this database."""
        return run_sql(self.address, statement)[0]

    def people(self) -> list[str]:
        """Whose settings and snapshots are in it."""
        return sorted({row["user_id"] for table in ("app_state", "snapshots") for row in self.query(f"select distinct user_id from {table}")})


async def main(port: str, output_folder: str) -> int:
    """Run the whole check; return the number of problems."""
    output = pathlib.Path(output_folder)
    output.mkdir(parents=True, exist_ok=True)
    base_url = f"http://localhost:{port}"
    session_secret = secrets.token_urlsafe(33)
    first_key, second_key = (base64.b64encode(secrets.token_bytes(32)).decode() for _ in range(2))
    problems: list[str] = []
    seen: list[str] = []

    def ok(condition: bool, message: str) -> None:
        print("✓" if condition else "✗", message)
        if not condition:
            problems.append(message)

    first, second = PersonalDatabase(), PersonalDatabase()
    app = None
    with tempfile.TemporaryDirectory(prefix="miradhana-install-") as install_folder:
        settings = {"AUTH_GOOGLE_ID": CLIENT_ID, "AUTH_GOOGLE_SECRET": "not-a-real-secret", "AUTH_SECRET": session_secret, "MIRADHANA_OWNER_EMAILS": OWNER, "MIRADHANA_DATA_DIR": install_folder, "MIRADHANA_DATA_SOURCES": "manual,kite-mcp"}
        private = {"MIRADHANA_ALLOW_OPEN": "true"}  # the check's databases are on this machine
        try:
            first.create()
            second.create()
            app = start_app(port, {**settings, **private, "MIRADHANA_ENCRYPTION_KEY": first_key})
            async with async_playwright() as playwright:
                browser = await playwright.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH") or None)

                async def person(email: str, width_name: str = "desktop"):
                    token = subprocess.run(["node", "--input-type=module", "-e", MAKE_SESSION, email, session_secret], capture_output=True, text=True, check=True).stdout.strip()
                    context = await browser.new_context(viewport={"width": WIDTHS[width_name], "height": 900}, device_scale_factor=2)
                    await context.add_cookies([{"name": "authjs.session-token", "value": token, "url": base_url}])
                    page = await context.new_page()
                    page.on("pageerror", lambda error: ok(False, f"no page error for {email}: {error}"))
                    return page

                async def call(page, method: str, path: str, body=None, headers=None):
                    response = await page.request.fetch(f"{base_url}{path}", method=method, data=body, headers={"origin": base_url, **(headers or {})})
                    text = await response.text()
                    seen.append(text)
                    return response.status, json.loads(text) if text.startswith(("{", "[")) else text

                async def shoot(email: str, path: str, wait_for: str, name: str):
                    for width_name in WIDTHS:
                        shown = await person(email, width_name)
                        await shown.goto(f"{base_url}{path}")
                        await shown.get_by_text(wait_for).first.wait_for()
                        await shown.wait_for_timeout(500)
                        await shown.screenshot(path=str(output / f"{name}-{width_name}.png"))
                        if await shown.evaluate("document.documentElement.scrollWidth > innerWidth"):
                            ok(False, f"{name} fits at {width_name} width")
                        await shown.context.close()

                # Inviting
                stranger = await person(FIRST)
                ok((await call(stranger, "GET", "/api/me"))[0] in (401, 403), "someone not invited yet is kept out")
                owner = await person(OWNER)
                await owner.goto(f"{base_url}/settings/account")
                await owner.get_by_label("Invite a Google account").fill(FIRST)
                await owner.get_by_role("button", name="Invite").click()
                invitation = urllib.parse.parse_qs(urllib.parse.urlparse(await owner.get_by_role("link", name="Open in Gmail").get_attribute("href")).query)
                ok(invitation["to"] == [FIRST] and base_url in invitation["body"][0] and "MySQL" in invitation["body"][0], "the invitation is written, to the right person, with this address")
                await owner.locator("section", has=owner.get_by_role("heading", name="People")).screenshot(path=str(output / "invited-desktop.png"))
                phone_owner = await person(OWNER, "phone")
                await phone_owner.goto(f"{base_url}/settings/account")
                await phone_owner.get_by_label("Invite a Google account").fill(SECOND)
                await phone_owner.get_by_role("button", name="Invite").click()
                await phone_owner.get_by_role("link", name="Open in Gmail").wait_for()
                await phone_owner.locator("section", has=phone_owner.get_by_role("heading", name="People")).screenshot(path=str(output / "invited-phone.png"))

                # Before connecting
                one, two = await person(FIRST), await person(SECOND)
                await one.goto(f"{base_url}/overview")
                await one.get_by_role("heading", name="Connect your database first").wait_for()
                await shoot(FIRST, "/overview", "Connect your database first", "connect-first")
                await shoot(FIRST, "/settings/my-database", "Nowhere yet", "nowhere-yet")
                for method, path in [("GET", "/api/portfolio"), ("GET", "/api/state"), ("GET", "/api/budget"), ("GET", "/api/account/export")]:
                    status, answer = await call(one, method, path)
                    ok(status == 409 and answer.get("needsDatabase") is True, f"{method} {path} asks for a database first ({status})")
                ok((await call(one, "PUT", "/api/state", {"hiddenModules": ["tax"]}))[0] == 409, "nothing can be saved yet")

                # Connecting, on the page
                await one.get_by_role("link", name="Connect a database").click()
                await one.get_by_role("button", name="Connect your own database").click()
                ok(await one.get_by_role("button", name="SQLite").count() == 0, "a file on the server isn't offered")
                await one.get_by_label("Connection string").fill(first.address)
                if CERTIFICATE:
                    await one.locator("summary").click()
                    await one.get_by_label("CA certificate").fill(CERTIFICATE)
                await one.get_by_role("button", name="Connect", exact=True).click()
                await one.get_by_role("button", name="Set up and connect").click()
                await one.locator(".pill.ok", has_text="Connected").wait_for(timeout=60_000)
                await shoot(FIRST, "/settings/my-database", "Last check", "connected")
                body = {"url": second.address, "certificate": CERTIFICATE or None, "createTables": True}
                ok((await call(two, "PUT", "/api/me/database", body, {"origin": "https://evil.example"}))[0] == 403, "another site can't connect one")
                ok((await call(two, "PUT", "/api/me/database", {**body, "url": "sqlite:mine.db"}))[0] in (400, 422), "a file on the server is refused")
                status, answer = await call(two, "PUT", "/api/me/database", body)
                ok(status == 200 and answer["connection"] is not None, f"the second person connects theirs ({status} {answer.get('error', '')})")

                # Whose data goes where
                csv = "type,name,id,category,units,invested,current,sip\nfund,{name},INF000000001,Equity,10,1000,1250.5,500\n"
                for page, name in [(one, "First Fund"), (two, "Second Fund"), (owner, "Owner Fund")]:
                    status, answer = await call(page, "POST", "/api/portfolio/import", {"csv": csv.format(name=name)})
                    ok(status == 200, f"{name} saves ({status} {answer.get('error', '')})")
                    await call(page, "PUT", "/api/state", {"hiddenModules": ["tax"]})
                ok(first.people() == [FIRST] and second.people() == [SECOND], f"each database holds only its own person ({first.people()}, {second.people()})")
                for page, name, other in [(one, "First Fund", SECOND), (two, "Second Fund", OWNER), (owner, "Owner Fund", FIRST)]:
                    _, portfolio = await call(page, "GET", "/api/portfolio", headers={"x-miradhana-person": other})
                    ok([fund["name"] for fund in portfolio["funds"]] == [name], f"{name} is all its owner sees, also with {other}'s name in a forged header")
                _, made = await call(one, "POST", "/api/portfolio/sync-token")
                token = made.get("token", "")
                visitor = await browser.new_context()
                holding = {"tradingsymbol": "EXAMPLE", "exchange": "NSE", "isin": "INE000000001", "quantity": 4, "average_price": 100, "last_price": 120, "pnl": 80, "close_price": 119}
                sent = await visitor.request.post(f"{base_url}/api/portfolio/ingest", data={"fundHoldings": [], "stockHoldings": [holding]}, headers={"authorization": f"Bearer {token}", "x-miradhana-person": SECOND})
                ok(sent.status == 200, f"holdings sent with a sync token are saved ({sent.status} {(await sent.text())[:120]})")
                ok(first.people() == [FIRST] and second.people() == [SECOND] and "EXAMPLE" in json.dumps((await call(one, "GET", "/api/portfolio"))[1]["stocks"]), "in the token's own person's database")
                await visitor.close()
                for page, path in [(owner, "/api/me/database"), (one, "/api/settings/database"), (one, "/api/settings/encryption"), (one, "/api/members")]:
                    ok((await call(page, "GET", path))[0] == 403, f"{path} is shut to people it isn't for")

                # A new encryption key, finished with "Encrypt again"
                stop_app(app)
                app = start_app(port, {**settings, **private, "MIRADHANA_ENCRYPTION_KEY": second_key, "MIRADHANA_ENCRYPTION_KEY_PREVIOUS": first_key})
                status, answer = await call(owner, "POST", "/api/settings/encryption")
                ok(status == 200 and answer["encrypted"] == 2 and answer["counts"]["outdated"] == 0, f"Encrypt again covers people's connections ({status} {answer})")
                stop_app(app)
                app = start_app(port, {**settings, "MIRADHANA_ENCRYPTION_KEY": second_key})
                status, answer = await call(one, "POST", "/api/me/database/test", {"url": first.address, "certificate": CERTIFICATE or None})
                ok(status == 422 and "same machine" in answer["error"], f"on a server that isn't private, a database on someone's own computer is explained ({answer})")
                _, answer = await call(one, "GET", "/api/me/database")
                ok(answer["connection"] is not None and "same machine" in (answer["problem"] or ""), "one saved earlier opens with the new key, and says why it isn't used")
                for path in ("/api/portfolio", "/api/account/export", "/api/finance/insights"):
                    status, answer = await call(one, "GET", path)
                    ok(status in (502, 503) and "same machine" in str(answer), f"{path} says why instead of showing nothing, and never falls back to the install's database ({status})")
                await shoot(FIRST, "/overview", "Your portfolio couldn't be loaded", "unreachable")
                await one.goto(f"{base_url}/overview")
                await one.get_by_text("Your portfolio couldn't be loaded").wait_for()
                ok(await one.get_by_text("Nothing needs you today").count() == 0, "Overview doesn't guess that nothing is due")
                stop_app(app)
                app = start_app(port, {**settings, **private, "MIRADHANA_ENCRYPTION_KEY": second_key})
                ok((await call(one, "GET", "/api/portfolio"))[1]["funds"][0]["name"] == "First Fund", "the new key alone opens their data")

                # Leaving
                status, answer = await call(one, "DELETE", "/api/account", {"confirm": FIRST})
                ok(status == 200 and first.people() == [], f"deleting the account empties that person's database ({status} {answer})")
                ok((await call(owner, "DELETE", f"/api/members?email={SECOND}"))[0] == 200 and (await call(two, "GET", "/api/me"))[0] in (401, 403), "removing an invite shuts that person out")
                ok(second.people() == [SECOND], "and leaves their data in their database")
                await call(owner, "POST", "/api/members", {"email": SECOND})
                ok((await call(two, "GET", "/api/me"))[1].get("needsDatabase") is True, "Miradhana forgot the way to it")
                ok([fund["name"] for fund in (await call(owner, "GET", "/api/portfolio"))[1]["funds"]] == ["Owner Fund"], "the owner's data is still there")
                await browser.close()
            ok(not any(database.password in text for database in (first, second) for text in seen), "no answer ever contained a password")
        finally:
            if app:
                stop_app(app)
            first.drop()
            second.drop()

    for problem in problems:
        print(f"PEOPLE: {problem}")
    print(f"people: {len(problems)} problem(s); screenshots in {output}")
    return len(problems)


if __name__ == "__main__":
    if len(sys.argv) != 3 or not SERVER:
        raise SystemExit(__doc__)
    sys.exit(1 if asyncio.run(main(*sys.argv[1:])) else 0)
