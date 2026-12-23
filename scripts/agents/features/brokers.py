"""
Brokers check: Settings → Brokers (its own page) has Your brokers (the
connections, with no dead buttons on the demo) and Add a broker (every
connector this install switches on, with its action, and the rest folded under
"off on this install"), General settings no longer carries them, Overview
splits the money by broker and links to the page, every fund shows its broker
pills, and the broker filter narrows the fund table to one broker.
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
    if await run.page.get_by_role("heading", name="Add a broker").count():
        run.problem("General settings still carries the broker connectors; they belong on Settings → Brokers")

    await run.open("/settings/brokers")
    for heading in ("Your brokers", "Add a broker"):
        if not await run.page.get_by_role("heading", name=heading, exact=True).count():
            run.problem(f"/settings/brokers has no '{heading}' heading")
    for connection in connections:
        label = connection.get("via") or connection.get("broker")
        if label and not await run.page.get_by_text(label, exact=False).count():
            run.problem(f"Settings → Brokers doesn't show the {label} connection")
    if answer.get("demo") and await run.page.locator(".broker-list").get_by_role("button").count():
        run.problem("The demo's made-up connections show buttons that can't work")
    connectors = answer.get("connectors") or []
    if len(connectors) < 5:
        run.problem(f"/api/brokers lists {len(connectors)} connectors; Miradhana has 5 (Kite quick connect, your own Kite app, Groww, Angel One, CAS)")
    usable = run.page.locator("ul.connector-list:not(.off)")
    folded = run.page.locator("details.connectors-off ul.connector-list.off")
    try:
        await run.page.locator(".connector-list").first.wait_for(state="attached", timeout=10000)
    except Exception:  # noqa: BLE001 - reported below as missing rows
        pass
    for connector in connectors:
        label = connector.get("label", "")
        where = usable if connector.get("on") else folded
        row = where.locator("li", has_text=label)
        if not await row.count():
            place = "the connectors you can use" if connector.get("on") else "the folded 'off on this install' group"
            run.problem(f"{label} isn't listed under {place}")
            continue
        text = await row.first.text_content() or ""
        if not connector.get("on") and "Off on this install" not in text:
            run.problem(f"{label} is off on this install but its row doesn't say so: {text!r}")
        if connector.get("reads") and connector["reads"] not in text:
            run.problem(f"{label}'s row doesn't say what it reads")
        if connector.get("on") and not connector.get("connected") and not await row.first.locator("a.btn, button.btn").count():
            run.problem(f"{label} is on but its row has no action")
    if await folded.count():
        hint = await run.page.locator("details.connectors-off").first.text_content() or ""
        if "MIRADHANA_DATA_SOURCES" not in hint:
            run.problem("The folded group doesn't say which setting switches its connectors on")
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
