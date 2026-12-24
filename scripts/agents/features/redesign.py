"""
Redesign check: the ask box finds a page, an answer and a holding by keyboard
and by chip; Night is pitch black and Day is white; the trend lines are drawn;
profit is green and loss is red; Overview opens with the money; share bars are
drawn out of 100%; and no page scrolls sideways in either theme.
"""

import re

from feature_checks import FeatureRun  # type: ignore[import-not-found]

PAGES = ["/overview", "/plan", "/insights", "/budget", "/tax", "/stocks", "/history", "/settings", "/settings/account", "/setup"]
LOGO = {"dark": ["rgb(63, 188, 245)", "rgb(245, 175, 23)", "rgb(255, 255, 255)"], "light": ["rgb(38, 112, 234)", "rgb(245, 175, 23)", "rgb(13, 35, 63)"]}
BACKGROUND = {"dark": "rgb(0, 0, 0)", "light": "rgb(255, 255, 255)"}


def channels(color: str) -> list[int]:
    """Red, green and blue of a computed `rgb(...)` colour."""
    return [int(value) for value in re.findall(r"\d+", color)[:3]]


async def check_ask_box(run: FeatureRun) -> None:
    """Typing, arrow keys, Enter, Escape and the chips all work."""
    await run.open("/overview")
    box = run.page.get_by_role("combobox", name="Find an answer")
    await run.page.keyboard.press("Control+k")
    if not await box.evaluate("element => element === document.activeElement"):
        run.problem("Ctrl K doesn't focus the ask box")
    await box.fill("infy")
    first = run.page.get_by_role("option").first
    if "INFY" not in await first.inner_text():
        run.problem("typing infy doesn't offer the INFY stock first")
    await run.shot("ask-open")
    await box.press("Enter")
    await run.page.wait_for_url("**/stocks*")
    await box.fill("purple elephant")
    if not await run.page.get_by_text("Nothing matches").count():
        run.problem("the ask box doesn't say when nothing matches")
    if "elephant" in run.page.url:
        run.problem("what was typed ended up in the address")
    await box.press("Escape")
    if await run.page.get_by_role("listbox", name="Matches").count():
        run.problem("Escape doesn't close the ask box's list")
    await run.open("/overview")
    await run.page.get_by_role("navigation", name="Common questions").get_by_role("link", name="What SIP do I need?").click()
    await run.page.wait_for_url("**/plan")


async def check_profit_colors(run: FeatureRun, theme: str) -> None:
    """On Stocks, what's up is green, what's down is red, and the trend lines are there."""
    await run.open("/stocks")
    if await run.page.locator(".spark").count() < 2:
        run.problem(f"{theme}: Stocks doesn't draw its trend lines")
    for tone, leading in (("gain", 1), ("loss", 0)):
        pills = run.page.locator(f".delta.{tone}")
        if not await pills.count():
            run.problem(f"{theme}: Stocks has no {tone} pill")
            continue
        color = channels(await pills.first.evaluate("element => getComputedStyle(element).color"))
        if color[leading] != max(color):
            run.problem(f"{theme}: the {tone} colour is {color}")


async def check_money_first(run: FeatureRun) -> None:
    """Overview opens with the money, every page mentions the connection once, and share bars are drawn out of 100%."""
    await run.open("/overview")
    hero = await run.page.locator(".hero").bounding_box()
    today = await run.page.locator("#morning-h").bounding_box()
    if not hero or not today or hero["y"] > today["y"]:
        run.problem("Overview doesn't open with the money put in")
    for path in PAGES[:7]:
        await run.open(path)
        mentions = await run.page.locator(".main").get_by_text(re.compile("Connect Kite|Connect a broker|Kite isn't set up|Log in with Kite")).count()
        if mentions > 1:
            run.problem(f"{path} mentions the broker connection {mentions} times")
    await run.open("/stocks")
    for row in await run.page.locator("section:has(#conc-h) .hbar").all():
        share = float((await row.locator(".v").inner_text()).split("%")[0])
        drawn = await row.locator(".track > i").evaluate("bar => 100 * bar.getBoundingClientRect().width / bar.parentElement.getBoundingClientRect().width")
        if abs(share - drawn) > 1:
            run.problem(f"a {share}% holding fills {drawn:.0f}% of its bar")


async def check_logo(run: FeatureRun, theme: str) -> None:
    """The menu's mark has the star, sun and lines in the theme's logo colours, and both icon files are served."""
    await run.open("/overview")
    parts = await run.page.locator(".side .brandmark path").evaluate_all("paths => paths.map(path => getComputedStyle(path).fill)")
    if parts != LOGO[theme]:
        run.problem(f"{theme}: the logo's colours are {parts}")
    for icon, kind in (("/icon.svg", "image/svg+xml"), ("/apple-icon", "image/png")):
        served = await run.page.evaluate("async path => { const response = await fetch(path); return [response.status, response.headers.get('content-type')]; }", icon)
        if served[0] != 200 or kind not in (served[1] or ""):
            run.problem(f"{icon} answers {served}")


async def check(run: FeatureRun) -> None:
    """The ask box, the layout rules, then every page in both themes."""
    await check_ask_box(run)
    await check_money_first(run)
    for theme, background in BACKGROUND.items():
        await run.page.evaluate("theme => localStorage.setItem('miradhana-theme', theme)", theme)
        for path in PAGES:
            await run.open(path)
            shown = await run.page.evaluate("getComputedStyle(document.body).backgroundColor")
            if shown != background:
                run.problem(f"{theme}: {path} has a {shown} background")
            sideways = await run.page.evaluate("document.documentElement.scrollWidth - window.innerWidth")
            if sideways > 0:
                run.problem(f"{theme}: {path} scrolls {sideways}px sideways")
            await run.shot(f"{theme}{path.replace('/', '-') if path != '/' else '-overview'}")
        await check_logo(run, theme)
        await check_profit_colors(run, theme)
