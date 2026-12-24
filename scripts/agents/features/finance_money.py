"""
Finance money check: the numbers agree with each other. For the demo
portfolio, every fund and stock's broker parts add up to its totals, nothing
is negative or NaN, the Overview hero shows the money put in that the API
reports, and the insights carry no broken numbers. Run by every finance
change (see .claude/agents/finance.md).
"""

from feature_checks import FeatureRun, non_finite_numbers, rupees  # type: ignore[import-not-found]

UNITS_TOLERANCE = 0.001
RUPEE_TOLERANCE = 1.0


def check_parts(run: FeatureRun, kind: str, holding: dict, units_key: str) -> None:
    """A holding's broker parts must add up to its units, money put in and worth."""
    name = holding.get("name") or holding.get("symbol") or holding.get("id")
    for key in (units_key, "invested", "current"):
        value = holding.get(key)
        if not isinstance(value, (int, float)) or value < 0:
            run.problem(f"{kind} {name}: {key} is {value!r}, expected a number of 0 or more")
    parts = holding.get("brokers") or []
    if not parts:
        return
    for key, tolerance in ((units_key, UNITS_TOLERANCE), ("invested", RUPEE_TOLERANCE), ("current", RUPEE_TOLERANCE)):
        part_key = "units" if key == units_key else key
        total = sum(part.get(part_key, 0) for part in parts)
        if abs(total - holding.get(key, 0)) > tolerance:
            run.problem(f"{kind} {name}: broker parts add up to {total} {key}, the holding says {holding.get(key)}")
    brokers = [part.get("broker") for part in parts]
    if len(brokers) != len(set(brokers)):
        run.problem(f"{kind} {name}: the same broker appears twice in its parts {brokers}")


async def check(run: FeatureRun) -> None:
    """Portfolio, insights and the Overview hero agree."""
    portfolio = await run.api("/api/portfolio")
    if not portfolio:
        return
    funds, stocks = portfolio.get("funds", []), portfolio.get("stocks", [])
    if not funds:
        run.problem("the demo portfolio has no funds")
    for fund in funds:
        check_parts(run, "fund", fund, "units")
    for stock in stocks:
        check_parts(run, "stock", stock, "quantity")
    for path in non_finite_numbers(portfolio):
        run.problem(f"/api/portfolio has a broken number at {path}")

    insights = await run.api("/api/finance/insights")
    if insights:
        for path in non_finite_numbers(insights):
            run.problem(f"/api/finance/insights has a broken number at {path}")
        xirr = (insights.get("returns") or {}).get("portfolio", {}).get("xirr")
        if isinstance(xirr, (int, float)) and not -1 < xirr < 2:
            run.problem(f"portfolio XIRR {xirr:.2%} is outside -100%..200%")

    invested = sum(fund["invested"] for fund in funds) + sum(stock["invested"] for stock in stocks)
    await run.open("/overview")
    hero = run.page.locator(".hero .figure-hero")
    if not await hero.count():
        run.problem("Overview has no hero figure")
    else:
        shown = (await hero.first.inner_text()).strip()
        if shown != rupees(invested):
            run.problem(f"Overview hero shows {shown}, the API's money put in is {rupees(invested)}")
