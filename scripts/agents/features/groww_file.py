"""
Groww's holdings file: Settings → Brokers → Groww → Connect takes the Excel
statement Groww gives you. The file is read in the browser and only its
holdings table is sent, so the name and client code above the table never
leave it. The stocks then show under a Groww pill, and Disconnect takes them
out again. On the public demo nothing can be saved, so it only explains.

Runs last (RUNS_LAST), after demo_makes_way, because saving replaces the demo
data; it disconnects at the end, so each width starts clean.
"""

import json
import pathlib
import zipfile
from xml.sax.saxutils import escape

from feature_checks import FeatureRun  # type: ignore[import-not-found]

RUNS_LAST = True

PERSON = "Example Person"
CLIENT_CODE = "0000000000"
STATEMENT = [
    ["Name", PERSON],
    ["Unique Client Code", CLIENT_CODE],
    ["Holdings statement for stocks as on 26-12-2026"],
    ["Stock Name", "ISIN", "Quantity", "Average buy price", "Buy value", "Closing price", "Closing value", "Unrealised P&L"],
    ["EXAMPLE BANK LTD", "INE000A01010", 10, 1500, 15000, 1600.5, 16005, 1005],
    ["SAMPLE & SONS LTD", "INE000B01018", 4, 250, 1000, 240, 960, -40],
]


def write_statement(path: pathlib.Path) -> None:
    """A made-up Groww stock statement as a small .xlsx file."""
    rows = []
    for cells in STATEMENT:
        texts = [f"<c><v>{cell}</v></c>" if isinstance(cell, (int, float)) else f'<c t="inlineStr"><is><t>{escape(cell)}</t></is></c>' for cell in cells]
        rows.append(f"<row>{''.join(texts)}</row>")
    with zipfile.ZipFile(path, "w", zipfile.ZIP_DEFLATED) as workbook:
        workbook.writestr("xl/worksheets/sheet1.xml", f"<worksheet><sheetData>{''.join(rows)}</sheetData></worksheet>")


async def check(run: FeatureRun) -> None:
    """Upload the statement, compare what was sent and saved, then disconnect."""
    brokers = await run.api("/api/brokers")
    if brokers is None or brokers.get("demo"):
        return
    await run.open("/settings/brokers")
    row = run.page.locator("ul.broker-rows > li.broker-groww")
    await row.locator(".broker-row-head > button.btn").click()
    statement = run.output / "groww-statement.xlsx"
    write_statement(statement)
    await row.locator('input[type="file"]').set_input_files(str(statement))
    save = row.get_by_role("button", name="Save holdings")
    await run.page.wait_for_timeout(500)
    await run.shot("chosen")
    if await save.is_disabled():
        run.problem("Groww's Excel statement was chosen but Save holdings stays off")
        return
    async with run.page.expect_request("**/api/brokers/upload") as sending:
        await save.click()
    sent = json.dumps((await sending.value).post_data_json)
    if PERSON in sent or CLIENT_CODE in sent:
        run.problem("the upload sends the person's name or client code from the file")
    try:
        await run.page.locator(".broker-upload .notice.ok").wait_for(timeout=15000)
    except Exception:  # noqa: BLE001 - reported as a problem
        run.problem("no confirmation after saving Groww's statement")
        await run.shot("save-failed")
        return

    portfolio = await run.api("/api/portfolio") or {}
    stocks = {stock.get("isin"): stock for stock in portfolio.get("stocks", []) if any(part.get("broker") == "groww" for part in stock.get("brokers") or [])}
    for cells in STATEMENT[4:]:
        _, isin, quantity, _, invested, _, current, _ = cells
        stock = stocks.get(isin) or {}
        if (stock.get("quantity"), stock.get("invested"), stock.get("current")) != (quantity, invested, current):
            run.problem(f"{isin} should be {quantity} shares, {invested} put in and {current} today under Groww, got {stock}")

    await run.open("/settings/brokers")
    await run.shot("saved")
    run.page.on("dialog", lambda dialog: dialog.accept())
    await row.get_by_role("button", name="Disconnect").click()
    await run.page.wait_for_timeout(1500)
    portfolio = await run.api("/api/portfolio") or {}
    if any(stock.get("isin") in stocks for stock in portfolio.get("stocks", [])):
        run.problem("Groww's stocks are still in the portfolio after Disconnect")
