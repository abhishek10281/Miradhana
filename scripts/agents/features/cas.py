"""
CAS import check: a password-protected, made-up CAS is read on Settings in
the browser, the preview shows the right funds (adding the new one, marking
the one already held at Zerodha, dropping the redeemed one), every page sends
a strict Content-Security-Policy, and nothing that leaves the page carries the
PAN, name, e-mail, phone, password or the PDF. On the public demo Save is off;
elsewhere (the built-in in-memory database) Save adds only the new fund under
a CAS pill, and the server refuses an upload carrying a PAN.
"""

from fake_cas import FAKE_EMAIL, FAKE_NAME, FAKE_PAN, FAKE_PHONE, PASSWORD, fake_cas_pdf  # type: ignore[import-not-found]
from feature_checks import FeatureRun, rupees  # type: ignore[import-not-found]

SECRETS = {"PAN": FAKE_PAN, "name": FAKE_NAME, "e-mail": FAKE_EMAIL, "phone": FAKE_PHONE, "password": PASSWORD, "PDF bytes": "%PDF-"}


async def check(run: FeatureRun) -> None:
    """Settings → Brokers → the CAS statement row's Import, end to end in demo mode."""
    page_answer = await run.page.request.get(f"{run.base_url}/settings/brokers")
    policy = page_answer.headers.get("content-security-policy", "")
    for rule in ("connect-src 'self'", "form-action 'self'", "object-src 'none'", "frame-ancestors 'none'"):
        if rule not in policy:
            run.problem(f"/settings/brokers has no `{rule}` in its Content-Security-Policy (got {policy!r})")

    leaks: list[str] = []

    def watch(request) -> None:  # type: ignore[no-untyped-def]
        sent = request.url
        try:
            body = request.post_data_buffer
            if body:
                sent += "\n" + body.decode("latin-1")
        except Exception:  # noqa: BLE001 - a body Playwright can't read is skipped
            pass
        for label, secret in SECRETS.items():
            if secret in sent:
                leaks.append(f"{label} in {request.method} {request.url}")

    brokers = await run.api("/api/brokers")
    demo = bool(brokers and brokers.get("demo"))
    run.page.on("request", watch)
    try:
        await run.open("/settings/brokers")
        # Import while the CAS isn't connected yet, Upload again once a statement is saved.
        row = run.page.locator("ul.broker-rows > li.broker-cas")
        button = row.get_by_role("button", name="Import CAS statement").or_(row.get_by_role("button", name="Upload again"))
        try:
            await button.first.wait_for(timeout=10000)
        except Exception:  # noqa: BLE001 - reported below as a missing button
            pass
        if not await button.count():
            run.problem("Settings → Brokers has no 'Import' (or 'Upload again') button on the CAS statement row")
            return
        if await button.first.is_disabled():
            run.problem("The CAS statement's button is disabled on the demo; reading should work, only saving is off")
            return
        await button.first.click()

        # The browser reads a chosen file lazily, so it stays on disk for the whole check.
        statement = run.output / "fake-cas.pdf"
        statement.write_bytes(fake_cas_pdf())
        await run.page.locator('input[type="file"][accept*="pdf"]').set_input_files(str(statement))

        password = run.page.get_by_label("PDF password")
        try:
            await password.wait_for(timeout=10000)
        except Exception:  # noqa: BLE001
            run.problem("no password field after choosing a password-protected CAS")
            await run.shot("no-password")
            return
        if (await password.get_attribute("type")) != "password":
            run.problem("the CAS password field shows what's typed")
        if (await password.get_attribute("autocomplete")) not in ("off", "new-password"):
            run.problem("the CAS password field lets the browser save the password")

        await password.fill("wrong-password")
        await run.page.get_by_role("button", name="Open").click()
        try:
            await run.page.get_by_text("didn't open", exact=False).wait_for(timeout=10000)
        except Exception:  # noqa: BLE001
            run.problem("a wrong CAS password doesn't say it didn't open the PDF")

        await password.fill(PASSWORD)
        await run.page.get_by_role("button", name="Open").click()
        preview = run.page.locator(".cas-preview")
        try:
            await preview.wait_for(timeout=15000)
        except Exception:  # noqa: BLE001
            run.problem("no preview of the funds after opening the CAS")
            await run.shot("no-preview")
            return

        if await run.page.get_by_label("PDF password").count():
            value = await run.page.get_by_label("PDF password").input_value()
            if value:
                run.problem("the CAS password is still in its field after the statement was read")

        text = await preview.inner_text()
        rows = preview.locator("tbody tr")
        if await rows.count() != 2:
            run.problem(f"the preview lists {await rows.count()} funds; the statement holds 2 with units (one redeemed fund must be left out)")
        meadow = preview.locator("tbody tr", has_text="MEADOW LIQUID FUND")
        if not await meadow.count():
            run.problem("the preview leaves out MEADOW LIQUID FUND")
        else:
            row_text = await meadow.inner_text()
            for expected in ("25.5", "7654321", rupees(61200), "Adds"):
                if expected not in row_text:
                    run.problem(f"MEADOW LIQUID FUND's row doesn't show {expected!r}: {row_text!r}")
        banyan = preview.locator("tbody tr", has_text="BANYAN ELSS")
        if not await banyan.count():
            run.problem("the preview leaves out BANYAN ELSS TAX SAVER FUND")
        elif "Already at Zerodha" not in await banyan.inner_text():
            run.problem("BANYAN ELSS, held at Zerodha in the demo, isn't marked 'Already at Zerodha'")
        if "SHORT TERM" in text:
            run.problem("the redeemed fund (0 units) shows in the preview")
        if rupees(61200) not in await preview.locator(".cas-totals").inner_text():
            run.problem(f"the preview's totals don't say {rupees(61200)} is added")
        for label, secret in SECRETS.items():
            if secret in text:
                run.problem(f"the preview shows the {label}")

        save = run.page.get_by_role("button", name="Save funds")
        await run.shot("preview")
        if not await save.count():
            run.problem("the preview has no 'Save funds' button")
        elif demo:
            if not await save.is_disabled():
                run.problem("'Save funds' is enabled on the public demo")
        else:
            await save.click()
            try:
                await run.page.locator(".broker-upload .notice.ok").wait_for(timeout=15000)
            except Exception:  # noqa: BLE001
                run.problem("no confirmation after 'Save funds'")
                await run.shot("save-failed")
    finally:
        run.page.remove_listener("request", watch)
    for leak in leaks:
        run.problem(f"sent off the page: {leak}")

    if not demo:
        portfolio = await run.api("/api/portfolio")
        funds = {fund.get("id"): fund for fund in (portfolio or {}).get("funds", [])}
        added = [part for part in (funds.get("INF000DEMO09") or {}).get("brokers") or [] if part.get("broker") == "cas"]
        if not added or abs(added[0].get("units", 0) - 25.5) > 0.001:
            run.problem(f"after saving, /api/portfolio has no CAS part of 25.5 units for MEADOW LIQUID FUND (got {added})")
        if any(part.get("broker") == "cas" for part in (funds.get("INF000DEMO03") or {}).get("brokers") or []):
            run.problem("after saving, BANYAN ELSS (already at Zerodha) also got a CAS part: counted twice")
    refused = await run.page.request.post(
        f"{run.base_url}/api/brokers/upload",
        data={"broker": "cas", "funds": [{"isin": "INF000DEMO09", "name": f"FUND OF {FAKE_PAN}", "folio": "1", "units": 1, "invested": 1, "current": 1}]},
    )
    if refused.status not in ((403,) if demo else (400,)):
        run.problem(f"an upload carrying a PAN answered {refused.status}, not {'403 (demo)' if demo else '400'}")
