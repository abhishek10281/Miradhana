"""
Feature checks for the verify loop: each file in scripts/agents/features/ tests
one feature the way a person uses it, in demo mode (no sign-in, the built-in
database with demo data), at desktop and phone width. Where smoke.py only asks
"does every page open?", a feature check asks "does this feature do its job?":
it clicks, types, reads the API and compares the numbers on screen with it.

A check is a Python file with a `check(run)` coroutine (see `FeatureRun`
below). Checks run in file-name order, except that a check setting
`RUNS_LAST = True` (one that replaces the demo data, like the first real save)
runs after the rest. Write the check for a new feature first, watch it fail, then build
until it passes (CLAUDE.md, "Harness and loop").

Usage: python3 scripts/agents/feature_checks.py <app port> <output folder> [feature ...]
       (no feature names: run them all)
"""

import asyncio
import importlib.util
import math
import os
import pathlib
import sys
from dataclasses import dataclass, field
from typing import Any

from playwright.async_api import Page, async_playwright

FEATURE_FOLDER = pathlib.Path(__file__).parent / "features"
WIDTHS = {"desktop": 1440, "phone": 390}


@dataclass
class FeatureRun:
    """What a check gets: the page, the app's address, the width it runs at, and ways to report."""

    feature: str
    page: Page
    base_url: str
    width: str
    output: pathlib.Path
    problems: list[str] = field(default_factory=list)

    def problem(self, message: str) -> None:
        """Record a failure; the check carries on so one run shows every problem."""
        self.problems.append(f"{self.feature} ({self.width}): {message}")

    async def open(self, path: str) -> None:
        """Go to a page and wait for its data to load."""
        response = await self.page.goto(f"{self.base_url}{path}")
        if response is None or response.status >= 400:
            self.problem(f"{path} answered {response.status if response else 'nothing'}")
        await self.page.wait_for_load_state("networkidle")
        await self.page.wait_for_timeout(800)

    async def api(self, path: str) -> Any:
        """GET an API route as the demo user and return its JSON (None after recording a problem)."""
        response = await self.page.request.get(f"{self.base_url}{path}")
        if not response.ok:
            self.problem(f"GET {path} answered {response.status}")
            return None
        return await response.json()

    async def shot(self, name: str) -> None:
        """Save a full-page screenshot for the agent to look at."""
        await self.page.screenshot(path=str(self.output / f"{self.feature}-{name}-{self.width}.png"), full_page=True)


def rupees(amount: float) -> str:
    """₹ with Indian digit grouping and no paise, as inrFull in src/lib/format.ts writes it: 1045620 -> ₹10,45,620."""
    sign = "-" if amount < 0 else ""
    digits = str(round(abs(amount)))
    if len(digits) > 3:
        head, tail = digits[:-3], digits[-3:]
        groups = []
        while len(head) > 2:
            groups.insert(0, head[-2:])
            head = head[:-2]
        if head:
            groups.insert(0, head)
        digits = ",".join(groups + [tail])
    return f"{sign}₹{digits}"


def non_finite_numbers(value: Any, path: str = "") -> list[str]:
    """Paths inside a JSON value whose number is NaN or infinite (JSON can carry them as null, so null is fine)."""
    found: list[str] = []
    if isinstance(value, float) and not math.isfinite(value):
        found.append(path or "(root)")
    elif isinstance(value, dict):
        for key, item in value.items():
            found += non_finite_numbers(item, f"{path}.{key}")
    elif isinstance(value, list):
        for index, item in enumerate(value):
            found += non_finite_numbers(item, f"{path}[{index}]")
    return found


def load_checks(names: list[str]) -> dict[str, Any]:
    """The feature modules to run: the named ones, or every file in features/."""
    files = sorted(FEATURE_FOLDER.glob("*.py"))
    modules: dict[str, Any] = {}
    for file in files:
        if file.stem.startswith("_") or (names and file.stem not in names):
            continue
        spec = importlib.util.spec_from_file_location(f"feature_{file.stem}", file)
        module = importlib.util.module_from_spec(spec)  # type: ignore[arg-type]
        spec.loader.exec_module(module)  # type: ignore[union-attr]
        modules[file.stem] = module
    missing = [name for name in names if name not in modules]
    if missing:
        raise SystemExit(f"No feature check named {', '.join(missing)} in {FEATURE_FOLDER}")
    # A check that replaces the demo data goes last, so every other check still sees it.
    return dict(sorted(modules.items(), key=lambda item: bool(getattr(item[1], "RUNS_LAST", False))))


async def main(port: str, output_folder: str, names: list[str]) -> int:
    """Run every chosen check at desktop and phone width; return the number of problems."""
    output = pathlib.Path(output_folder)
    output.mkdir(parents=True, exist_ok=True)
    checks = load_checks(names)
    problems: list[str] = []
    async with async_playwright() as playwright:
        browser = await playwright.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH") or None)
        for feature, module in checks.items():
            for width_name, width in WIDTHS.items():
                context = await browser.new_context(viewport={"width": width, "height": 900})
                page = await context.new_page()
                run = FeatureRun(feature, page, f"http://localhost:{port}", width_name, output)
                page.on("pageerror", lambda error, run=run: run.problem(f"page error: {error}"))
                try:
                    await module.check(run)
                except Exception as error:  # a check that crashes is a failure, not a stop
                    run.problem(f"check stopped: {type(error).__name__}: {error}")
                    await run.shot("stopped")
                problems += run.problems
                await context.close()
        await browser.close()
    for problem in problems:
        print(f"FEATURE: {problem}")
    print(f"features: {len(checks)} checked, {len(problems)} problem(s); screenshots in {output}")
    return len(problems)


if __name__ == "__main__":
    if len(sys.argv) < 3:
        raise SystemExit(__doc__)
    sys.exit(1 if asyncio.run(main(sys.argv[1], sys.argv[2], sys.argv[3:])) else 0)
