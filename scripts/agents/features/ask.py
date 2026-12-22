"""
Ask check: every suggested question is answered, and the figures under each
answer match the API the pages use. In demo mode no model is set up, so the
question box stays hidden and a typed question is refused.
"""

import re

from feature_checks import FeatureRun, rupees  # type: ignore[import-not-found]


async def expected_figures(run: FeatureRun) -> dict[str, list[str]]:
    """For each suggested question, values that must be on screen, read from the pages' own API routes."""
    worth = await run.api("/api/finance/networth")
    insights = await run.api("/api/finance/insights")
    budget = await run.api("/api/budget")
    stocks = await run.api("/api/stocks/insights")
    portfolio = await run.api("/api/portfolio")
    if not (worth and insights and budget and stocks and portfolio):
        return {}
    holdings = portfolio["funds"] + portfolio["stocks"]
    invested = sum(holding["invested"] for holding in holdings)
    monthly = sum(sip["amount"] for sip in portfolio["sips"].values())
    top_stock = stocks["concentration"]["rows"][0]
    return {
        "What is my portfolio worth?": [rupees(worth["portfolio"]), rupees(invested)],
        "What is my net worth?": [rupees(worth["total"]), rupees(worth["owned"])],
        "Which SIPs am I running?": [rupees(monthly)],
        "How much have I spent this month?": [rupees(budget["summary"]["spent"])],
        "What return have I made?": [rupees(insights["returns"]["portfolio"]["gain"]).replace("-₹", "−₹")],
        "How concentrated are my stocks?": [top_stock["symbol"], f"{top_stock['share']:.1f}%", f"{stocks['concentration']['top3']:.1f}%"],
    }


async def check(run: FeatureRun) -> None:
    """Ask each suggestion, compare its figures, then check what's refused."""
    await run.open("/ask")
    await run.shot("empty")
    expected = await expected_figures(run)
    info = await run.api("/api/ask")
    if info and len(info["suggestions"]) != len(expected):
        run.problem(f"{len(info['suggestions'])} suggestions are offered but {len(expected)} are checked here")
    for question, values in expected.items():
        button = run.page.get_by_role("button", name=question)
        if not await button.count():
            run.problem(f"no suggestion '{question}'")
            continue
        await button.click()
        answer = run.page.locator("article").last
        try:
            await answer.get_by_text("Figures used").wait_for(timeout=15000)
        except Exception:
            run.problem(f"'{question}' got no answer with figures: {await answer.inner_text()!r}")
            continue
        sentences = await answer.locator("p").first.inner_text()
        for value in values:
            if value not in sentences:
                run.problem(f"'{question}' should say {value}, but says {sentences!r}")
    await run.shot("answers")
    if await run.page.evaluate("document.documentElement.scrollWidth > window.innerWidth"):
        run.problem("/ask scrolls sideways")
    if await run.page.get_by_label("Your question").count():
        run.problem("the question box shows although no model is set up")
    await run.page.get_by_role("button", name=re.compile("New chat")).click()
    if await run.page.locator("article").count():
        run.problem("New chat doesn't clear the answers")
    refusals = [({"question": "What am I worth?"}, {}, 403), ({"suggestion": "nope"}, {}, 400), ({"suggestion": "worth"}, {"Origin": "https://elsewhere.example"}, 403), ({"question": "x" * 20000}, {}, 413)]
    for body, headers, status in refusals:
        response = await run.page.request.post(f"{run.base_url}/api/ask", data=body, headers=headers)
        if response.status != status:
            run.problem(f"POST /api/ask with {str(body)[:40]} and {headers} answered {response.status}, not {status}")
