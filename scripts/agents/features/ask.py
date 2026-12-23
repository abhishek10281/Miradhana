"""
Ask check: every ready-made question can be reached by its topic and is
answered with the figures the pages' own API gives, and the screen behaves like
a chat: it fills the window, the box stays in view and long chats scroll inside
it. In demo mode no model is set up, so the box finds ready-made questions and
a typed question sent to the API is refused.
"""

from datetime import date

from feature_checks import FeatureRun, rupees  # type: ignore[import-not-found]


def signed(amount: float) -> str:
    """Rupees as an answer writes them, with a real minus sign."""
    return rupees(amount).replace("-₹", "−₹")


def percent(share: float) -> str:
    """A percentage as an answer writes it."""
    return f"{'−' if share < 0 else ''}{abs(share):.1f}%"


async def expected_figures(run: FeatureRun) -> dict[str, dict[str, list[str]]]:
    """For each topic and question, values that must be on screen, read from the pages' own API routes."""
    today = date.today()
    last_month = f"{today.year - 1}-12" if today.month == 1 else f"{today.year}-{today.month - 1:02d}"
    worth = await run.api("/api/finance/networth")
    insights = await run.api("/api/finance/insights")
    budget = await run.api("/api/budget")
    earlier = await run.api(f"/api/budget?month={last_month}")
    stocks = await run.api("/api/stocks/insights")
    portfolio = await run.api("/api/portfolio")
    if not (worth and insights and budget and earlier and stocks and portfolio):
        return {}
    this_month, before = budget["summary"], earlier["summary"]
    holdings = portfolio["funds"] + portfolio["stocks"]
    invested = sum(holding["invested"] for holding in holdings)
    biggest = max(holdings, key=lambda holding: holding["current"])
    sips = sorted(portfolio["sips"].values(), key=lambda sip: -sip["amount"])
    monthly = sum(sip["amount"] for sip in sips)
    missed = len(insights["sipChecks"]["missing"])
    top_stock = stocks["concentration"]["rows"][0]
    tracked = insights["returns"]["holdings"]
    funds = sorted((holding for holding in tracked if holding["kind"] == "mf"), key=lambda holding: -holding["xirr"])
    shares = sorted((holding for holding in tracked if holding["kind"] == "stock"), key=lambda holding: -holding["xirr"])

    def kind(category: str) -> list[str]:
        """Worth and money put in for one kind of fund, gold ETFs counted as gold."""
        rows = [fund for fund in portfolio["funds"] if fund["category"] == category]
        rows += [stock for stock in portfolio["stocks"] if category == "Gold" and "gold" in stock["kind"].lower()]
        return [signed(sum(row["current"] for row in rows)), signed(sum(row["invested"] for row in rows))]

    def performance(holding: dict) -> list[str]:
        """A holding's name, yearly return and gain."""
        return [holding["name"], percent(holding["xirr"] * 100), signed(holding["gain"])]

    return {
        "Portfolio": {
            "What is my portfolio worth?": [rupees(worth["portfolio"]), rupees(invested)],
            "What is my net worth?": [rupees(worth["total"]), rupees(worth["owned"])],
            "What is my biggest holding?": [biggest.get("name") or biggest["symbol"], rupees(biggest["current"])],
            "How much do I have in equity funds?": kind("Equity"),
            "How much do I have in debt funds?": kind("Debt"),
            "How much gold do I hold?": kind("Gold"),
            "How much do I owe on loans?": [rupees(worth["owed"])],
        },
        "Returns": {
            "What return have I made?": [signed(insights["returns"]["portfolio"]["gain"])],
            "Which fund has done best?": performance(funds[0]),
            "Which fund is the weakest?": performance(funds[-1]),
            "Which fund made me the most money?": [max(funds, key=lambda fund: fund["gain"])["name"], signed(max(fund["gain"] for fund in funds))],
        },
        "SIPs": {
            "Which SIPs am I running?": [rupees(monthly), sips[0]["fund"]],
            "How much goes into SIPs each month?": [rupees(monthly), str(len(sips))],
            "What is my biggest SIP?": [rupees(sips[0]["amount"]), sips[0]["fund"]],
            "Have I missed a SIP?": [f": {missed}, out of {len(sips)}"],
        },
        "Spending": {
            "How much have I spent this month?": [rupees(this_month["spent"])],
            "What's left to spend this month?": [signed(this_month["left"]), rupees(this_month["saved"])],
            "What did I spend the most on this month?": [this_month["byCategory"][0]["category"], rupees(this_month["byCategory"][0]["amount"])],
            "How much did I spend last month?": [rupees(before["spent"]), rupees(before["byCategory"][0]["amount"])],
            "How much did I save last month?": [rupees(before["saved"])],
        },
        "Stocks": {
            "How concentrated are my stocks?": [top_stock["symbol"], percent(top_stock["share"]), percent(stocks["concentration"]["top3"])],
            "What are my stocks worth?": [rupees(stocks["current"]), rupees(stocks["invested"])],
            "Which stock has done best?": performance(shares[0]),
            "Which stock has done worst?": performance(shares[-1]),
        },
    }


async def check_frame(run: FeatureRun, when: str) -> None:
    """The chat fills the window: the page itself never scrolls, and the box is in view above the tab bar."""
    page_scrolls = await run.page.evaluate("[document.documentElement.scrollHeight > window.innerHeight, document.documentElement.scrollWidth > window.innerWidth]")
    if any(page_scrolls):
        run.problem(f"the page itself scrolls {when} (down, sideways: {page_scrolls})")
    covered = await run.page.evaluate("""() => {
      const box = document.querySelector('.chat-foot').getBoundingClientRect();
      const bar = document.querySelector('.tabbar').getBoundingClientRect();
      return box.bottom > (bar.height ? bar.top : window.innerHeight) + 1;
    }""")
    if covered:
        run.problem(f"the question box is cut off {when}")


async def read_answer(run: FeatureRun, question: str, values: list[str]) -> None:
    """Wait for the newest answer and compare it with the values expected."""
    answer = run.page.locator("article").last
    try:
        await answer.get_by_text("Figures used").wait_for(timeout=15000)
    except Exception:
        run.problem(f"'{question}' got no answer with figures: {await answer.inner_text()!r}")
        return
    if question not in await answer.inner_text():
        run.problem(f"the newest answer isn't to '{question}'")
    sentences = await answer.locator("p").first.inner_text()
    for value in values:
        if value not in sentences:
            run.problem(f"'{question}' should say {value}, but says {sentences!r}")


async def check(run: FeatureRun) -> None:
    """Ask every ready-made question by topic, use the box, then check what's refused."""
    expected = await expected_figures(run)
    await run.open("/ask")
    await run.shot("empty")
    await check_frame(run, "before a question")
    page = run.page
    info = await run.api("/api/ask")
    count = sum(len(questions) for questions in expected.values())
    if info and len(info["suggestions"]) != count:
        run.problem(f"{len(info['suggestions'])} questions are offered but {count} are checked here")
    for topic, questions in expected.items():
        for question, values in questions.items():
            await page.get_by_role("group", name="Topics").get_by_role("button", name=topic, exact=True).click()
            button = page.get_by_role("region", name="Ready-made questions").get_by_role("button", name=question, exact=True)
            if not await button.count():
                run.problem(f"no question '{question}' under {topic}")
                continue
            await button.click()
            await read_answer(run, question, values)
            await page.get_by_role("button", name="New chat").click()
            if await page.locator("article").count():
                run.problem("New chat doesn't clear the answers")

    # A long chat: type to find a question, then carry on with the ones offered above the box.
    box = page.get_by_label("Your question")
    await box.fill("how much gold")
    await box.press("Enter")
    await read_answer(run, "How much gold do I hold?", expected.get("Portfolio", {}).get("How much gold do I hold?", []))
    for _turn in range(6):
        more = page.get_by_role("group", name="More questions").get_by_role("button").first
        question = await more.inner_text()
        await more.click()
        await read_answer(run, question, [])
        await page.locator("article").last.locator("summary").click()
    if len(await page.locator("article").all()) != 7:
        run.problem("a chat of seven questions doesn't show seven answers")
    await run.shot("chat")
    await check_frame(run, "in a long chat")
    if not await page.evaluate("(() => { const list = document.querySelector('.chat-scroll'); return list.scrollHeight > list.clientHeight && list.scrollTop > 0; })()"):
        run.problem("a long chat doesn't scroll to its newest answer")
    await box.fill("weather in Pune")
    if not await page.get_by_text("No ready-made question fits").count():
        run.problem("typing something no question fits doesn't say so")
    if await page.get_by_role("button", name="Ask", exact=True).is_enabled():
        run.problem("a question that can't be answered here can be sent")

    refusals = [({"question": "What am I worth?"}, {}, 403), ({"suggestion": "nope"}, {}, 400), ({"suggestion": "worth"}, {"Origin": "https://elsewhere.example"}, 403), ({"question": "x" * 20000}, {}, 413)]
    for body, headers, status in refusals:
        response = await page.request.post(f"{run.base_url}/api/ask", data=body, headers=headers)
        if response.status != status:
            run.problem(f"POST /api/ask with {str(body)[:40]} and {headers} answered {response.status}, not {status}")
