"""
The demo makes way for real data: on an install that can save, the first real
save (here a CAS statement saved from Settings → Brokers) drops the demo's
made-up stocks and funds, so only what was saved is left. /api/portfolio stops
saying `madeUp`, keeps only the statement's two funds under a CAS pill (none of
the demo's funds, stocks or SIPs), and Settings → Brokers no longer lists the
demo's made-up connections. On the public demo nothing can be saved, so the
demo stays and `madeUp` is never set.

Runs last (RUNS_LAST), because it replaces the demo data the other checks use.
The desktop run saves; the phone run checks the same result at phone width.
"""

from fake_cas import PASSWORD, fake_cas_pdf  # type: ignore[import-not-found]
from feature_checks import FeatureRun  # type: ignore[import-not-found]

RUNS_LAST = True

DEMO_FUNDS = {"INF000DEMO01", "INF000DEMO02", "INF000DEMO04", "INF000DEMO05"}
STATEMENT_UNITS = {"INF000DEMO03": 10.0, "INF000DEMO09": 25.5}


async def save_statement(run: FeatureRun) -> bool:
    """Import the made-up CAS on Settings → Brokers and save it, as a person would. True when the save was confirmed."""
    await run.open("/settings/brokers")
    row = run.page.locator("ul.broker-rows > li.broker-cas")
    button = row.get_by_role("button", name="Import CAS statement")
    try:
        await button.wait_for(timeout=10000)
    except Exception:  # noqa: BLE001 - reported below
        run.problem("the CAS statement row has no 'Import CAS statement' button before the first save")
        return False
    await button.click()
    statement = run.output / "fake-cas.pdf"
    statement.write_bytes(fake_cas_pdf())
    await run.page.locator('input[type="file"][accept*="pdf"]').set_input_files(str(statement))
    password = run.page.get_by_label("PDF password")
    await password.wait_for(timeout=10000)
    await password.fill(PASSWORD)
    await run.page.get_by_role("button", name="Open").click()
    await run.page.locator(".cas-preview").wait_for(timeout=15000)
    await run.shot("before-save")
    await run.page.get_by_role("button", name="Save funds").click()
    try:
        await run.page.locator(".broker-upload .notice.ok").wait_for(timeout=15000)
    except Exception:  # noqa: BLE001
        run.problem("no confirmation after 'Save funds'")
        await run.shot("save-failed")
        return False
    return True


async def check(run: FeatureRun) -> None:
    """The first real save replaces the demo's made-up portfolio with what was saved."""
    brokers = await run.api("/api/brokers")
    portfolio = await run.api("/api/portfolio") or {}
    if brokers and brokers.get("demo"):
        if portfolio.get("madeUp"):
            run.problem("the public demo says its portfolio will be replaced (madeUp), but it can't save anything")
        return

    if portfolio.get("madeUp"):
        if not DEMO_FUNDS & {fund.get("id") for fund in portfolio.get("funds", [])}:
            run.problem("/api/portfolio says madeUp but holds none of the demo's funds")
        if not await save_statement(run):
            return
    elif run.width == "desktop":
        run.problem("before any real save, /api/portfolio doesn't say the demo portfolio is madeUp")

    portfolio = await run.api("/api/portfolio") or {}
    if portfolio.get("madeUp"):
        run.problem("after the first real save, /api/portfolio still says madeUp")
    funds = {fund.get("id"): fund for fund in portfolio.get("funds", [])}
    if set(funds) != set(STATEMENT_UNITS):
        run.problem(f"after the first real save the funds are {sorted(funds)}, not just the statement's {sorted(STATEMENT_UNITS)}")
    for fund_id, units in STATEMENT_UNITS.items():
        parts = (funds.get(fund_id) or {}).get("brokers") or []
        if [part.get("broker") for part in parts] != ["cas"] or abs(parts[0].get("units", 0) - units) > 0.001:
            run.problem(f"{fund_id} should be {units} units under CAS only, got {parts}")
    if portfolio.get("stocks"):
        run.problem(f"the demo's made-up stocks are still there: {[stock.get('symbol') for stock in portfolio['stocks']]}")
    leftover_sips = DEMO_FUNDS & set((portfolio.get("sips") or {}).keys())
    if leftover_sips:
        run.problem(f"the demo's SIPs are still there: {sorted(leftover_sips)}")

    await run.open("/settings/brokers")
    page_text = await run.page.locator("main").inner_text()
    if "Made-up connection" in page_text:
        run.problem("Settings → Brokers still lists the demo's made-up connections after a real save")
    await run.shot("after-save")
    await run.open("/overview")
    if "SUNRISE FLEXI CAP" in (await run.page.locator("main").inner_text()).upper():
        run.problem("Overview still shows the demo's made-up SUNRISE FLEXI CAP FUND")
    await run.shot("overview-after-save")
