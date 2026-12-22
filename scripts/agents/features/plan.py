"""
Plan check: "What SIP do I need?" answers with a monthly amount, and a higher
target asks for a higher SIP.
"""

import re

from feature_checks import FeatureRun  # type: ignore[import-not-found]


def monthly_amount(text: str) -> int | None:
    """The first "₹43,872 a month" amount in a text, in rupees."""
    match = re.search(r"₹([\d,]+) a month", text)
    return int(match.group(1).replace(",", "")) if match else None


async def check(run: FeatureRun) -> None:
    """The answer exists and moves the right way when the target goes up."""
    await run.open("/plan")
    body = await run.page.locator("main").inner_text()
    first = monthly_amount(body)
    if first is None:
        run.problem("Plan doesn't answer with a monthly SIP (no '₹… a month')")
        await run.shot("no-answer")
        return
    target = run.page.get_by_label(re.compile(r"^Target"))
    if not await target.count():
        run.problem("Plan has no Target field")
        return
    current_target = int(re.sub(r"\D", "", await target.first.input_value()) or 0)
    await target.first.fill(str(max(current_target, 1_000_000) * 2))
    await run.page.wait_for_timeout(600)
    second = monthly_amount(await run.page.locator("main").inner_text())
    if second is None or second <= first:
        run.problem(f"doubling the target moved the SIP from ₹{first:,} to {second if second is None else f'₹{second:,}'}; it should rise")
    await run.shot("doubled-target")
