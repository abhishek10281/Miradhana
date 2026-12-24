"""
Database settings check, in demo mode: Settings → Database says where data is
kept, explains why an open install can't change its database (no form, and the
API refuses too), and shows the encryption state without a key. The form is
opened with the lock lifted in the browser only: picking a kind, pasting an
address and never showing a pasted password. Connecting a
real Postgres is checked by scripts/agents/database-settings-check.ts, which
needs one.
"""

from feature_checks import FeatureRun  # type: ignore[import-not-found]


async def check(run: FeatureRun) -> None:
    """The Database tab, its lock note and the refused change."""
    view = await run.api("/api/settings/database")
    if view is None:
        return
    if view.get("lock") != "open":
        run.problem(f"an install without sign-in reports lock {view.get('lock')!r}; anyone could change its database")
    await run.open("/settings")
    tab = run.page.get_by_role("navigation", name="Settings").get_by_role("link", name="Database")
    if not await tab.count():
        run.problem("Settings has no Database tab for the owner")
        return
    await tab.click()
    heading = run.page.get_by_role("heading", name="Database", exact=True)
    await heading.wait_for(timeout=10000)
    panel = run.page.locator("section", has=heading)
    await panel.get_by_text("Built-in database").wait_for(timeout=10000)
    if not await panel.get_by_text("MIRADHANA_ALLOW_OPEN=true").count():
        run.problem("the Database tab doesn't say why the database can't be changed here")
    if await panel.get_by_role("button", name="Connect your own database").count():
        run.problem("the Database tab offers a connection it will refuse")
    if not await run.page.get_by_role("heading", name="Encryption", exact=True).count():
        run.problem("the Database tab has no Encryption section")
    await run.page.wait_for_timeout(500)
    await run.shot("locked")
    refused = await run.page.request.put(f"{run.base_url}/api/settings/database", headers={"origin": run.base_url}, data={"url": "postgresql://user:example@db.example.com/postgres"})
    if refused.status != 409:
        run.problem(f"PUT /api/settings/database answered {refused.status} on an open install; it should refuse with 409")
    foreign = await run.page.request.put(f"{run.base_url}/api/settings/database", headers={"origin": "https://elsewhere.example"}, data={"url": "x"})
    if foreign.status != 403:
        run.problem(f"PUT /api/settings/database from another site answered {foreign.status}; it should be 403")
    await check_form(run, view)


async def check_form(run: FeatureRun, view: dict) -> None:
    """The form as an owner who may change the database sees it; the server stays locked, so nothing can be saved."""
    pattern = "**/api/settings/database"
    await run.page.route(pattern, lambda route: route.fulfill(json={**view, "lock": None}))
    try:
        await run.open("/settings/database")
        await run.page.get_by_role("button", name="Connect your own database").click()
        form = run.page.locator("form.database-form")
        await form.get_by_role("button", name="Connect", exact=True).click()
        if not await form.get_by_role("alert").filter(has_text="connection string first").count():
            run.problem("Connect with nothing typed doesn't say what is missing")
        address = form.get_by_label("Connection string")
        await address.fill("mariadb://person:example@db.example.com/miradhana")
        picked = await form.locator("button[aria-pressed=true]").all_inner_texts()
        if picked != ["MariaDB"]:
            run.problem(f"a pasted MariaDB address picks {picked}")
        if await address.get_attribute("type") != "password":
            run.problem("the connection string isn't hidden while it is pasted")
        await form.get_by_role("button", name="SQLite").click()
        left_over = await form.get_by_label("File name").input_value()
        if left_over:
            run.problem("switching to SQLite shows the pasted connection string, password included")
        await run.page.wait_for_timeout(300)
        await run.shot("form")
    finally:
        await run.page.unroute(pattern)
