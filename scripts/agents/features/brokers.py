"""
Brokers check: Settings → Brokers (its own page) lists the connections and a
card for every connector with its state, General settings no longer carries
them, Overview splits the money by broker and links to the page, every fund
shows its broker pills, and the broker filter narrows the fund table to one
broker.
"""

from feature_checks import FeatureRun  # type: ignore[import-not-found]


async def check(run: FeatureRun) -> None:
    """Settings → Brokers, the By-broker card, pills and the filter."""
    answer = await run.api("/api/brokers")
    if answer is None:
        return
    connections = answer.get("connections") or []
    if not connections:
        run.problem("/api/brokers lists no connections in demo mode")

    await run.open("/settings")
    tabs = run.page.get_by_role("navigation", name="Settings")
    if not await tabs.get_by_role("link", name="Brokers").count():
        run.problem("Settings has no Brokers tab")
    if await run.page.get_by_role("heading", name="All connectors").count():
        run.problem("General settings still carries the broker connectors; they belong on Settings → Brokers")

    await run.open("/settings/brokers")
    if not await run.page.get_by_role("heading", name="Brokers", exact=True).count():
        run.problem("/settings/brokers has no Brokers heading")
    for connection in connections:
        label = connection.get("via") or connection.get("broker")
        if label and not await run.page.get_by_text(label, exact=False).count():
            run.problem(f"Settings → Brokers doesn't show the {label} connection")
    connectors = answer.get("connectors") or []
    if len(connectors) < 5:
        run.problem(f"/api/brokers lists {len(connectors)} connectors; Miradhana has 5 (Kite quick connect, your own Kite app, Groww, Angel One, CAS)")
    catalog = run.page.locator(".connector-list")
    try:
        await catalog.wait_for(timeout=10000)
    except Exception:  # noqa: BLE001 - reported below as missing cards
        pass
    for connector in connectors:
        card = catalog.locator("li", has_text=connector.get("label", ""))
        if not await card.count():
            run.problem(f"All connectors has no card for {connector.get('label')}")
            continue
        text = await card.first.inner_text()
        expected = "Off on this install" if not connector.get("on") else None
        if expected and expected not in text:
            run.problem(f"{connector.get('label')} is off on this install but its card doesn't say so: {text!r}")
        if connector.get("reads") and connector["reads"] not in text:
            run.problem(f"{connector.get('label')}'s card doesn't say what it reads")
    await run.shot("settings")

    await run.open("/")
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
