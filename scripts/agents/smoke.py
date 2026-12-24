"""
Browser smoke test for the verify loop: opens every page of an app running in
open mode (no sign-in) with demo data, and fails on page errors, console errors
or a crashed section. Screenshots go to the output folder for the agent to look at.

Usage: python3 scripts/agents/smoke.py <app port> <output folder>
"""

import asyncio
import os
import pathlib
import sys

from playwright.async_api import async_playwright

PAGES = ["/", "/overview", "/plan", "/insights", "/budget", "/tax", "/stocks", "/history", "/ask", "/settings", "/settings/brokers", "/settings/account", "/settings/database", "/setup"]
WIDTHS = {"desktop": 1440, "phone": 390}


async def main(port: str, output_folder: str) -> int:
    """Visit every view at desktop and phone width; return the number of problems found."""
    output = pathlib.Path(output_folder)
    output.mkdir(parents=True, exist_ok=True)
    problems: list[str] = []
    async with async_playwright() as playwright:
        # CHROMIUM_PATH points at a browser already on the machine when Playwright's own download isn't available.
        browser = await playwright.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH") or None)
        for width_name, width in WIDTHS.items():
            context = await browser.new_context(viewport={"width": width, "height": 900})
            page = await context.new_page()
            page.on("pageerror", lambda error: problems.append(f"page error on {page.url}: {error}"))
            page.on("console", lambda message: problems.append(f"console error on {page.url}: {message.text}") if message.type == "error" else None)

            async def check(view_name: str) -> None:
                await page.wait_for_timeout(1500)
                if await page.get_by_text("This section hit a snag").count():
                    problems.append(f"crashed section on {view_name} ({width_name})")
                await page.screenshot(path=str(output / f"{width_name}{view_name.replace('/', '_') or '_home'}.png"))

            for path in PAGES:
                response = await page.goto(f"http://localhost:{port}{path}")
                if response is None or response.status >= 400:
                    problems.append(f"{path} answered {response.status if response else 'nothing'}")
                await check(path)
            await context.close()
        await browser.close()
    for problem in problems:
        print(f"SMOKE: {problem}")
    print(f"smoke: {len(problems)} problem(s); screenshots in {output}")
    return len(problems)


if __name__ == "__main__":
    sys.exit(1 if asyncio.run(main(*sys.argv[1:3])) else 0)
