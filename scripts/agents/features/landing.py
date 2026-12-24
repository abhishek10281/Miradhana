"""
Landing page check: the example planner answers with the figure the goal
formula gives and follows every control, each question shows its answer, the
page says what Miradhana is not, never shows the app's menu, and asks the
server for nobody's data.
"""

import math
import re

from feature_checks import FeatureRun  # type: ignore[import-not-found]


def monthly_sip(target: float, years: int, rate: float) -> int:
    """SIP that grows to `target` in `years` at `rate` % a year, added monthly, rounded up to a rupee."""
    monthly_rate = (1 + rate / 100) ** (1 / 12) - 1
    return math.ceil(target * monthly_rate / ((1 + rate / 100) ** years - 1))


async def check(run: FeatureRun) -> None:
    """Uses the page as a visitor would."""
    page = run.page
    asked: list[str] = []
    page.on("request", lambda request: asked.append(request.url) if "/api/" in request.url else None)
    await run.open("/")

    async def expect_answer(target: float, years: int, rate: float) -> None:
        text = await page.locator(".land-answer b").inner_text()
        shown = int(re.sub(r"\D", "", text) or 0)
        wanted = monthly_sip(target, years, rate)
        if abs(shown - wanted) > 1:
            run.problem(f"{target:,.0f} in {years} years at {rate}% shows ₹{shown:,}; the formula gives ₹{wanted:,}")

    async def expect_mood(rate: int, wanted: str, wait: int = 900) -> None:
        await page.get_by_role("button", name=f"{rate}%", exact=True).click()
        await page.wait_for_timeout(wait)
        mood = await page.locator(".land-panel .land-sun").get_attribute("data-mood")
        if mood != wanted:
            run.problem(f"at {rate}% the sun is {mood}, not {wanted}")
        await run.shot(f"sun-{wanted}")

    await expect_answer(10_000_000, 15, 10)
    await run.shot("top")
    await expect_mood(12, "giggling")
    await expect_mood(6, "angry")
    await expect_mood(4, "furious")
    # 2% blows it up: about a second of swelling, the burst, then it comes back scorched.
    await expect_mood(2, "scorched", 3400)
    await expect_answer(10_000_000, 15, 2)
    await expect_mood(10, "calm")
    await page.get_by_role("button", name="₹50 L", exact=True).click()
    await expect_answer(5_000_000, 15, 10)
    await page.get_by_role("button", name="6%", exact=True).click()
    await expect_answer(5_000_000, 15, 6)
    for years in (3, 30):
        await page.get_by_role("slider").fill(str(years))
        await expect_answer(5_000_000, years, 6)
        await run.shot(f"{years}-years")

    questions = page.locator(".land-questions button")
    answers = set()
    for index in range(await questions.count()):
        await questions.nth(index).click()
        answers.add(await page.locator(".land-reply-answer").inner_text())
        overflow = await page.evaluate("document.querySelector('.land-reply').scrollWidth - document.querySelector('.land-reply').clientWidth")
        if overflow > 0:
            run.problem(f"answer {index + 1} is {overflow}px too wide")
        await run.shot(f"answer-{index + 1}")
    if len(answers) != 5:
        run.problem(f"five questions gave {len(answers)} different answers")

    body = await page.locator("main").inner_text()
    for words in ("isn't registered with SEBI", "not registered with SEBI as an investment adviser", "Made-up figures", "not a forecast"):
        if words not in body:
            run.problem(f"the page doesn't say “{words}”")
    if await page.locator("nav.side, nav.tabbar, .ask-box").count():
        run.problem("the app's menu or ask box shows on the landing page")
    if asked:
        run.problem(f"the landing page asked the server for data: {sorted(set(asked))}")
    if await page.evaluate("document.documentElement.scrollWidth > window.innerWidth"):
        run.problem("the page scrolls sideways")
    await page.locator("summary").first.click()
    if not await page.get_by_text("It isn't an investment adviser, research analyst or broker").is_visible():
        run.problem("opening a question doesn't show its answer")
    if await page.locator(".land-doors .btn.primary").first.get_attribute("href") != "/overview":
        run.problem("without sign-in, the main button doesn't open the app")
