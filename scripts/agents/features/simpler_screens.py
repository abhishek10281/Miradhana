"""
Simpler screens check: each split page shows one tab at a time, the open tab is
in the address and survives a reload, arrow keys move between tabs, a link that
names a section opens the tab holding it, and nothing got lost in the move.
"""

from feature_checks import FeatureRun  # type: ignore[import-not-found]

# Each page's tabs in order, with the headings every tab must show (demo data).
PAGES: dict[str, dict[str, list[str]]] = {
    "/overview": {
        "Summary": ["Today", "Alerts", "Where it's invested", "This month", "Weekly review"],
        "Net worth": ["What it's made of", "Assets and loans"],
        "Holdings": ["By broker", "Mutual funds", "By purpose", "Stocks"],
    },
    "/stocks": {
        "Holdings": ["Today"],
        "Mix": ["Concentration", "Watch-outs", "By sector", "Sector tags", "Gain by holding"],
        "Trades and tax": ["From your tradebook", "Lots you hold", "Realised gains by financial year"],
    },
    "/budget": {
        "This month": ["Share of salary", "Bills this month", "Extras this month"],
        "Transactions": ["Import a statement", "Spending patterns"],
        "Setup": ["Your setup", "Your category rules"],
    },
    "/insights": {
        "Returns": ["Returns since tracking", "Rebalancing", "Financial independence"],
        "SIPs": ["SIP checks", "SIP calendar"],
        "Before you sell": ["Before you sell"],
        "Withdrawals": ["Withdrawals and transfers (SWP/STP)"],
    },
    "/history": {
        "SIPs": ["SIPs by financial year", "SIP changes"],
        "Money in and out": ["Invested and value over time", "Put in by month", "Redemptions and switches", "Recent changes"],
    },
    "/tax": {
        "Estimate": ["Advance tax"],
        "Salary slips": ["Salary slips"],
        "Gains": ["Capital gains this year", "Unrealised gains"],
    },
}
# Settings' tabs are pages of their own, with the headings each must show.
SETTINGS = {
    "General": ["Modules", "Alerts", "Data sources"],
    "Brokers": ["Brokers"],
    "Account": ["Account", "Activity"],
}
# Links from before the tabs that must keep working: address, then the heading they open.
OLD_LINKS = {"/overview#funds-h": "Mutual funds", "/stocks#sector-h": "By sector", "/insights#sell-h": "Before you sell"}


async def check_page(run: FeatureRun, path: str, tabs: dict[str, list[str]]) -> None:
    """Every tab shows its own sections and hides the others'."""
    await run.open(path)
    for position, (tab_name, headings) in enumerate(tabs.items()):
        await run.page.get_by_role("tab", name=tab_name, exact=True).click()
        await run.page.wait_for_timeout(300)
        if await run.page.locator("[role=tabpanel]:visible").count() != 1:
            run.problem(f"{path}: {tab_name} doesn't show exactly one tab's content")
        for heading in headings:
            if not await run.page.locator("[role=tabpanel]:visible").get_by_role("heading", name=heading, exact=True).count():
                run.problem(f"{path}: {tab_name} has no '{heading}' section")
        sideways = await run.page.evaluate("document.documentElement.scrollWidth - window.innerWidth")
        if sideways > 0:
            run.problem(f"{path}: {tab_name} scrolls {sideways}px sideways")
        if ("tab=" in run.page.url) != (position > 0):
            run.problem(f"{path}: the address for {tab_name} is {run.page.url}")
        await run.shot(f"{path.strip('/').replace('/', '-') or 'overview'}-{tab_name.lower().replace(' ', '-')}")
    last = list(tabs)[-1]
    await run.page.reload()
    await run.page.wait_for_load_state("networkidle")
    chosen = run.page.get_by_role("tab", selected=True)
    if (await chosen.inner_text()).strip() != last:
        run.problem(f"{path}: reloading doesn't keep {last} open")
    await chosen.press("ArrowRight")
    if (await run.page.get_by_role("tab", selected=True).inner_text()).strip() != next(iter(tabs)):
        run.problem(f"{path}: the right arrow key doesn't move on to the first tab")


async def check(run: FeatureRun) -> None:
    """The tabs of every split page, then the links that predate them."""
    for path, tabs in PAGES.items():
        await check_page(run, path, tabs)
    await run.open("/settings")
    for tab_name, headings in SETTINGS.items():
        await run.page.get_by_role("navigation", name="Settings").get_by_role("link", name=tab_name, exact=True).click()
        await run.page.wait_for_timeout(1200)
        for heading in headings:
            if not await run.page.get_by_role("heading", name=heading, exact=True).count():
                run.problem(f"Settings → {tab_name} has no '{heading}' section")
        await run.shot(f"settings-{tab_name.lower()}")
    for link, heading in OLD_LINKS.items():
        await run.page.goto("about:blank")
        await run.open(link)
        if not await run.page.get_by_role("heading", name=heading, exact=True).is_visible():
            run.problem(f"{link} doesn't open the tab with '{heading}'")
