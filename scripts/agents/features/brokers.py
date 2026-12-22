"""
Brokers check: Settings lists the connections, Overview splits the money by
broker, every fund shows its broker pills, and the broker filter narrows the
fund table to one broker.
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
    if not await run.page.get_by_role("heading", name="Brokers").count():
        run.problem("Settings has no Brokers section")
    for connection in connections:
        label = connection.get("via") or connection.get("broker")
        if label and not await run.page.get_by_text(label, exact=False).count():
            run.problem(f"Settings → Brokers doesn't show the {label} connection")

    await run.open("/")
    if not await run.page.get_by_role("heading", name="By broker").count():
        run.problem("Overview has no By broker card")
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
