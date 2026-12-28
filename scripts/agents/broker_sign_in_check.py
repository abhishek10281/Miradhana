"""
Broker sign-in check for the verify loop: connects a broker the way a person
does, against a stand-in broker on this machine (never a real one):

- on a desktop, Connect opens the broker's page in a pop-up while Miradhana
  stays open; agreeing closes the pop-up and the page behind it shows the
  broker connected; saying no closes it too, and the page says so;
- the broker's page cuts its link to the window that opened it (as real ones
  may, with Cross-Origin-Opener-Policy), so this proves the way back needs none;
- on a phone, or when the browser blocks the pop-up, the same tab goes to the
  broker and comes back.

Both sign-in routes are tried: Zerodha's quick connect and the one the other
brokers share (as Upstox). The app runs with no Google sign-in and the
built-in database.

Usage: python3 scripts/agents/broker_sign_in_check.py <app port> <output folder>
"""

import asyncio
import base64
import json
import os
import pathlib
import secrets
import sys
import threading
import urllib.parse
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

from playwright.async_api import Browser, async_playwright

from sign_in_check import WIDTHS, start_app, stop_app

HOLDINGS = [{"trading_symbol": "EXAMPLE", "tradingsymbol": "EXAMPLE", "isin": "INE000A01010", "quantity": 4, "average_price": 1500, "ltp": 1600, "last_price": 1600}]


class StandInBroker(BaseHTTPRequestHandler):
    """A broker's MCP server and sign-in page: registers any app, asks the person, then gives a token and one made-up holding."""

    def log_message(self, *_) -> None:
        """Keep the check's output to its findings."""

    def send(self, status: int, body: str, content_type: str = "application/json", headers: dict[str, str] | None = None) -> None:
        """Answer with this body."""
        self.send_response(status)
        for name, value in {"content-type": content_type, "content-length": str(len(body.encode())), **(headers or {})}.items():
            self.send_header(name, value)
        self.end_headers()
        self.wfile.write(body.encode())

    def do_GET(self) -> None:
        """OAuth metadata and the sign-in page."""
        origin = f"http://{self.headers['host']}"
        address = urllib.parse.urlparse(self.path)
        if address.path.startswith("/.well-known/oauth-authorization-server"):
            return self.send(200, json.dumps({"issuer": origin, "authorization_endpoint": f"{origin}/authorize", "token_endpoint": f"{origin}/token", "registration_endpoint": f"{origin}/register"}))
        if address.path != "/authorize":
            return self.send(404, "{}")
        query = dict(urllib.parse.parse_qsl(address.query))
        agree, refuse = (f"{query['redirect_uri']}?{urllib.parse.urlencode({**answer, 'state': query['state']})}" for answer in ({"code": "made-up-code"}, {"error": "access_denied"}))
        page = f'<h1>Stand-in broker</h1><p><a href="{agree.replace("&", "&amp;")}">Agree</a> <a href="{refuse.replace("&", "&amp;")}">Refuse</a></p>'
        return self.send(200, page, "text/html", {"cross-origin-opener-policy": "same-origin"})

    def do_POST(self) -> None:
        """Registration, the token and the MCP calls."""
        body = self.rfile.read(int(self.headers.get("content-length") or 0)).decode()
        if self.path == "/register":
            return self.send(201, json.dumps({"client_id": "made-up-client"}))
        if self.path == "/token":
            return self.send(200, json.dumps({"access_token": "made-up-token", "expires_in": 3600, "token_type": "Bearer"}))
        if "authorization" not in self.headers:
            return self.send(401, "{}")
        message = json.loads(body)
        results = {
            "initialize": {"protocolVersion": "2025-06-18", "capabilities": {"tools": {}}, "serverInfo": {"name": "stand-in"}},
            "tools/list": {"tools": [{"name": "get_holdings"}]},
            "tools/call": {"content": [{"type": "text", "text": json.dumps(HOLDINGS)}]},
        }
        if "id" not in message:
            return self.send(202, "")
        return self.send(200, json.dumps({"jsonrpc": "2.0", "id": message["id"], "result": results.get(message["method"], {})}))


async def connect(browser: Browser, base_url: str, broker: str, answer: str, width_name: str, output: pathlib.Path, blocked: bool = False) -> list[str]:
    """Press Connect for one broker, give the stand-in this answer, and return the problems found."""
    case = f"{broker}, {answer}, {width_name}{', pop-up blocked' if blocked else ''}"
    problems: list[str] = []
    wants_popup = width_name == "desktop" and not blocked
    context = await browser.new_context(viewport={"width": WIDTHS[width_name], "height": 900})
    if blocked:
        await context.add_init_script("window.open = () => null")
    page = await context.new_page()
    page.on("pageerror", lambda error: problems.append(f"page error: {error} ({case})"))
    popups: list = []
    page.on("popup", popups.append)
    try:
        await page.goto(f"{base_url}/settings/brokers")
        link = page.get_by_role("link", name=f"Connect {broker}")
        await link.click()
        for _ in range(100):
            if popups or "/authorize" in page.url:
                break
            await page.wait_for_timeout(100)
        if bool(popups) != wants_popup:
            problems.append(f"Connect {'opened' if popups else 'did not open'} a pop-up ({case})")
        broker_page = popups[0] if popups else page
        await broker_page.get_by_role("link", name=answer).wait_for()
        if popups and page.url != f"{base_url}/settings/brokers":
            problems.append(f"with the pop-up open, the page behind it moved to {page.url} ({case})")
        await broker_page.get_by_role("link", name=answer).click()
        told = f"{broker} connected." if answer == "Agree" else f"{broker} sign-in was cancelled."
        await page.get_by_text(told).wait_for(timeout=15000)
        if urllib.parse.urlparse(page.url).path != "/settings/brokers":
            problems.append(f"sign-in ended on {page.url} ({case})")
        await page.wait_for_timeout(1000)
        if popups and not popups[0].is_closed():
            problems.append(f"the pop-up stays open at {popups[0].url} ({case})")
        await page.screenshot(path=str(output / f"broker-{broker}-{answer}-{width_name}{'-blocked' if blocked else ''}.png".lower()))
        if answer == "Agree":
            answered = await (await page.request.get(f"{base_url}/api/brokers")).json()
            mine = [connection for connection in answered["connections"] if connection["broker"] == broker.lower()]
            if not mine or mine[0]["status"] != "connected":
                problems.append(f"after agreeing, the connection is {mine} ({case})")
            for connection in mine:
                await page.request.delete(f"{base_url}/api/brokers?id={connection['id']}")
    except Exception as error:  # noqa: BLE001 - a case that stops is a finding, the others still run
        problems.append(f"stopped at {page.url}: {error} ({case})")
    await context.close()
    return problems


async def main(port: str, output_folder: str) -> int:
    """Run every case; return the number of problems."""
    output = pathlib.Path(output_folder)
    output.mkdir(parents=True, exist_ok=True)
    broker_server = ThreadingHTTPServer(("127.0.0.1", 0), StandInBroker)
    threading.Thread(target=broker_server.serve_forever, daemon=True).start()
    broker_url = f"http://127.0.0.1:{broker_server.server_port}"
    app = start_app(
        port,
        {
            "MIRADHANA_DATA_SOURCES": "manual,kite-mcp,upstox-mcp",
            "MIRADHANA_ENCRYPTION_KEY": base64.b64encode(secrets.token_bytes(32)).decode(),
            "KITE_MCP_URL": broker_url,
            "UPSTOX_MCP_URL": f"{broker_url}/mcp",
        },
    )
    problems: list[str] = []
    try:
        async with async_playwright() as playwright:
            browser = await playwright.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH") or None)
            for broker in ("Upstox", "Zerodha"):
                for answer, width_name, blocked in (("Refuse", "desktop", False), ("Agree", "desktop", False), ("Agree", "desktop", True), ("Agree", "phone", False)):
                    problems += await connect(browser, f"http://localhost:{port}", broker, answer, width_name, output, blocked)
            await browser.close()
    finally:
        stop_app(app)
        broker_server.shutdown()
    for found in problems:
        print(f"BROKER SIGN-IN: {found}")
    print(f"broker sign-in: {len(problems)} problem(s); screenshots in {output}")
    return len(problems)


if __name__ == "__main__":
    if len(sys.argv) < 3:
        raise SystemExit(__doc__)
    sys.exit(1 if asyncio.run(main(sys.argv[1], sys.argv[2])) else 0)
