"""
Portfolio error check: when the server can't read the saved portfolio, pages
say so and offer to try again. They must not ask the person to add their
holdings, or keep saying "Loading", as if there were none. Once the server
answers again, Try again brings the portfolio back.
"""

from feature_checks import FeatureRun  # type: ignore[import-not-found]

PAGES = ["/overview", "/stocks", "/plan"]
MESSAGE = "Your saved portfolio couldn't be read, so nothing is shown. Try again in a moment."


async def check(run: FeatureRun) -> None:
    """Make /api/portfolio fail in the browser, look at the pages, then let it work again."""

    async def refuse(route) -> None:  # type: ignore[no-untyped-def]
        await route.fulfill(status=503, json={"error": MESSAGE})

    for path in PAGES:
        await run.page.route("**/api/portfolio", refuse)
        await run.open(path)
        text = await run.page.locator("main").inner_text()
        if "once you add your holdings" in text:
            run.problem(f"{path} asks for holdings when they couldn't be read")
        if "Loading your portfolio" in text:
            run.problem(f"{path} says it is still loading after the read failed")
        if MESSAGE not in text:
            run.problem(f"{path} doesn't say that the portfolio couldn't be read")
        if path == PAGES[0]:
            await run.shot("failed")
        await run.page.unroute("**/api/portfolio", refuse)
        retry = run.page.get_by_role("button", name="Try again")
        if not await retry.count():
            run.problem(f"{path} has no Try again button")
            continue
        await retry.first.click()
        await run.page.wait_for_timeout(1500)
        if await retry.count():
            run.problem(f"{path} still shows the error after the portfolio could be read again")
