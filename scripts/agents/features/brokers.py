"""
Brokers check: Settings → Brokers (its own page) is one list with a row per
broker (Zerodha, Groww, INDmoney, Upstox, FYERS, Dhan, Angel One, the CAS statement), each with its logo
tile, and every row can be clicked to connect: Connect signs in, opens the upload, or, where it can't
work on this install, opens a note saying why. Each connection sits under its
broker's row; the demo's made-up ones carry no buttons. General settings no
longer carries brokers, Overview splits the money by broker and links to the
page, every fund shows its broker pills, and the broker filter narrows the
fund table to one broker.
"""

from feature_checks import FeatureRun  # type: ignore[import-not-found]

ROWS = (("zerodha", "Zerodha"), ("groww", "Groww"), ("indmoney", "INDmoney"), ("upstox", "Upstox"), ("fyers", "FYERS"), ("dhan", "Dhan"), ("angelone", "Angel One"), ("cas", "CAS statement"))


async def check(run: FeatureRun) -> None:
    """Settings → Brokers, the By-broker card, pills and the filter."""
    answer = await run.api("/api/brokers")
    if answer is None:
        return
    connections = answer.get("connections") or []
    if not connections:
        run.problem("/api/brokers lists no connections in demo mode")
    connectors = answer.get("connectors") or []
    if len(connectors) < 9:
        run.problem(f"/api/brokers lists {len(connectors)} connectors; Miradhana has 9 (Kite quick connect, your own Kite app, Groww, INDmoney, Upstox, FYERS, Dhan, Angel One, CAS)")

    await run.open("/settings")
    tabs = run.page.get_by_role("navigation", name="Settings")
    if not await tabs.get_by_role("link", name="Brokers").count():
        run.problem("Settings has no Brokers tab")
    if await run.page.locator("ul.broker-rows").count():
        run.problem("General settings still carries the broker list; it belongs on Settings → Brokers")

    await run.open("/settings/brokers?broker=not-saved&which=groww")
    if not await run.page.get_by_text("database refused to save the connection").count():
        run.problem("a connection the database refused to save doesn't say so")

    await run.open("/settings/brokers?broker=not-approved&which=indmoney")
    if not await run.page.get_by_text("INDmoney only accepts apps at addresses it has approved").count():
        run.problem("a broker that hasn't approved this install's address doesn't say so")
    await run.shot("not-approved")

    await run.open("/settings/brokers")
    if not await run.page.get_by_role("heading", name="Brokers", exact=True).count():
        run.problem("/settings/brokers has no 'Brokers' heading")
    listing = run.page.locator("ul.broker-rows")
    try:
        await listing.first.wait_for(state="attached", timeout=10000)
    except Exception:  # noqa: BLE001 - reported below as a missing list
        run.problem("Settings → Brokers has no list of brokers")
        await run.shot("no-list")
        return
    names = [name.strip() for name in await listing.locator(":scope > li .broker-row-head b").all_inner_texts()]
    expected = [label for _, label in ROWS]
    if names[: len(expected)] != expected:
        run.problem(f"Settings → Brokers lists {names}; it should list {expected}, a row each")

    for broker, label in ROWS:
        row = listing.locator(f":scope > li.broker-{broker}")
        if not await row.count():
            continue
        row = row.first
        own = [connector for connector in connectors if connector.get("broker") == broker]
        logo = row.locator(".broker-row-head > .broker-logo")
        if not await logo.count():
            run.problem(f"{label}'s row has no logo")
        else:
            size = await logo.first.bounding_box()
            if not size or size["width"] < 24 or abs(size["width"] - size["height"]) > 1:
                run.problem(f"{label}'s logo isn't a square tile of at least 24px: {size}")
            picture = logo.first.locator("img")
            if await picture.count():
                if not await picture.first.evaluate("image => image.complete && image.naturalWidth > 0"):
                    run.problem(f"{label}'s logo picture didn't load")
            elif not (await logo.first.locator("svg").count() or (await logo.first.text_content() or "").strip()):
                run.problem(f"{label}'s logo tile is empty")
        row_text = await row.text_content() or ""
        if own and not any(connector.get("reads", "") in row_text for connector in own):
            run.problem(f"{label}'s row doesn't say what it reads")
        if any(connector.get("connected") for connector in own):
            continue
        action = row.locator(".broker-row-head > a.btn, .broker-row-head > button.btn")
        if not await action.count():
            run.problem(f"{label} has no Connect: every broker should be one click from connecting")
            continue
        action = action.first
        if await action.is_disabled():
            run.problem(f"{label}'s Connect is disabled; it should connect or say why it can't")
            continue
        href = await action.get_attribute("href")
        if href:
            if not (href == "#kite" or href.startswith("/api/kite-mcp/login") or href.startswith(f"/api/brokers/{broker}/login")):
                run.problem(f"{label}'s Connect goes to {href!r}, not its sign-in")
            continue
        await action.click()
        await run.page.wait_for_timeout(300)
        note = row.locator(".notice[role=status]")
        upload = row.locator('input[type="file"]')
        if await upload.count():
            if broker == "groww" and ".xlsx" not in (await upload.first.get_attribute("accept") or ""):
                run.problem("Groww gives an Excel file, but its upload doesn't take .xlsx")
        elif await note.count():
            words = (await note.first.text_content() or "").strip()
            if not any(reason in words for reason in ("public demo", "MIRADHANA_DATA_SOURCES", "encryption key", "a database", "migration", "database update")):
                run.problem(f"{label}'s Connect opened a note that doesn't say why it can't connect: {words!r}")
            if "encryption key" in words and not await note.first.get_by_role("link", name="Open the setup check").count():
                run.problem(f"{label}'s note asks for an encryption key but doesn't link to the setup check")
        else:
            run.problem(f"Clicking {label}'s Connect did nothing: no sign-in, no upload and no note")
        if await action.get_attribute("aria-expanded") != "true":
            run.problem(f"{label}'s Connect doesn't say it opened something (aria-expanded)")
        await run.shot(f"connect-{broker}")
        await action.click()

    for connection in connections:
        broker = connection.get("broker")
        label = connection.get("via") or broker
        row = listing.locator(f":scope > li.broker-{broker}")
        if not await row.count() or label not in (await row.first.text_content() or ""):
            run.problem(f"the {label} connection isn't under its broker's row on Settings → Brokers")
            continue
        if connection.get("status") == "demo" or answer.get("demo"):
            line = row.first.locator(".broker-connection", has_text=label)
            if await line.get_by_role("button").count():
                run.problem(f"the made-up {label} connection shows buttons that can't work")
    await run.shot("settings")

    await run.open("/overview?tab=holdings")
    if not await run.page.get_by_role("heading", name="By broker").count():
        run.problem("Overview has no By broker card")
    manage = run.page.get_by_role("link", name="Manage brokers")
    if not await manage.count() or (await manage.first.get_attribute("href")) != "/settings/brokers":
        run.problem("Overview's 'Manage brokers' doesn't link to /settings/brokers")
    fund_rows = run.page.locator("tr:has(.broker-pills)")
    if not await fund_rows.count():
        run.problem("no fund row on Overview shows broker pills")
        await run.shot("no-pills")
        return

    chips = run.page.locator(".broker-filter .broker-chip:not(.all)")
    if not await chips.count():
        run.problem("Overview has no broker filter although the demo holds funds at several brokers")
        return
    chip = chips.first
    broker_name = (await chip.inner_text()).strip()
    await chip.click()
    await run.page.wait_for_timeout(400)
    if await chip.get_attribute("aria-pressed") != "true":
        run.problem(f"the {broker_name} filter chip doesn't show as chosen after a click")
    rows = run.page.locator("tr:has(.broker-pills)")
    for index in range(await rows.count()):
        pills = await rows.nth(index).locator(".broker-pill").all_inner_texts()
        if broker_name not in pills:
            run.problem(f"with {broker_name} chosen, a fund row still shows only {pills}")
            break
    await run.shot("filtered")
    await run.page.locator(".broker-filter .broker-chip.all").first.click()
