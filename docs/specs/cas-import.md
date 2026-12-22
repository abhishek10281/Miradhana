# CAS statement import

- Status: Building (PR pending)
- Owner agent: finance-brokers
- Last updated: 2026-12-22

## Problem

Brokers' MCP servers and exports only show the funds bought through that
broker. Funds bought on an AMC's site, through a bank, Kuvera or a
distributor never reach Miradhana, so "one portfolio" misses them. A
consolidated account statement (CAS) from CAMS or KFintech lists every
mutual fund folio a PAN holds, whoever sold it. Importing it fills the gap
without connecting anything new.

## User flow

1. The person downloads a detailed CAS (CAMS: "CAS - CAMS+KFintech", or
   KFintech / MF Central) as a PDF. It is protected with a password they set
   when asking for it.
2. Settings → Brokers → Add a broker → **CAS statement** → **Read a CAS
   statement**, and choose the PDF.
3. Miradhana asks for the PDF's password and reads it **in the browser**.
4. A preview lists each fund found: name, folio, units and value, and marks
   the ones already counted at a connected broker ("Already at Zerodha"). Only
   the rest are added, under a CAS pill.
5. **Save funds** sends just those rows to the server. The CAS connection then
   shows in the list with "Upload again" and "Disconnect".

On the public demo the whole read and preview work, and Save is off ("Run
your own copy to save").

## Screens

- **Settings → Brokers**, "Add a broker": the CAS option (method "Upload a
  file") with a **Read a CAS statement** button. It stays enabled on the demo.
- **CasUpload** (new, `src/components/settings/CasUpload.tsx`), opened under
  the list like the CSV upload:
  - choose file → "Reading…" → password field (type password, no autofill)
    with **Open**; a wrong password says so and keeps the field.
  - preview table: fund, folio, units, value, and a status column ("Adds" or
    "Already at <broker>"); totals underneath: "N funds · ₹X added from the
    statement · M already counted".
  - a line that says what leaves the device: "Only fund name, ISIN, folio,
    units, cost and value are sent. Your PAN, name, contact details and
    transactions stay on this device."
  - errors: not a CAS, a scanned PDF with no text, no funds found.
  - phone (390 px): the table keeps fund and value, folio and units move under
    the fund name; buttons wrap.
- Overview, Funds, By broker: CAS funds get the CAS pill like any broker.

## Data model

None. The CAS rows are a broker read for `cas`, saved through the existing
`saveConsolidated` (holding snapshot rows with `broker = 'cas'`) and a
`broker_connections` row (`method = 'upload'`), both from migration 0010.

## API

`POST /api/brokers/upload` (changed) also takes `{ broker: "cas", funds:
CasFund[] }` where each fund has exactly `isin`, `name`, `folio`, `units`,
`invested`, `current`. Answers `{ saved, funds, alreadyCounted, problems }`.
400 when a field is missing or extra, a number isn't finite or is negative,
there are more than 500 funds, or **anything in the body looks like a PAN or
an e-mail address**; 403 on a demo-only install; 409 before migration 0010.

## Logic

`src/lib/cas.ts`, tested in `scripts/test-cas.ts`:

- `parseCasLines(lines)`: walks the PDF's lines. A "Folio No:" line sets the
  folio; a line with an ISIN starts a scheme (its name is the text before
  "ISIN", without the scheme code, joined with the line above when the name
  wrapped); "Closing Unit Balance" gives units, then "Total Cost Value" (or
  "Cost Value") and "Market Value on <date>: INR" give cost and value. Rows
  with zero units are dropped. Everything else on the page is ignored and
  never returned.
- `casRemainder(casFunds, portfolioFunds)`: a CAS lists folios held through
  brokers too. For each ISIN, a CAS folio equal to the folio a broker already
  reports is skipped; otherwise the units already counted at other brokers are
  taken off and the rest added (never below zero), cost and value scaled the
  same way. Each skipped or reduced fund is reported as "already counted".
- `validateCasUpload(body)`: the server's check described under API.
- Re-uploading replaces the CAS part (the remainder is worked out again from
  the latest holdings); other brokers' parts stay.

## Privacy and security

A CAS holds the PAN, name, address, e-mail, phone and every transaction.

- The PDF is opened by pdf.js in the browser; its bytes and the password never
  leave the device. The password is used once and cleared; the lines read are
  dropped as soon as the funds are taken from them.
- Only the six fund fields above are kept in state or sent. Nothing is written
  to local storage, logs or error reports.
- Every page carries a Content-Security-Policy: `connect-src 'self'`,
  `img-src 'self' data: blob:`, `form-action 'self'`, `frame-ancestors
  'none'`, `object-src 'none'`, so scripts can't send data to another host in
  the background. CSP can't stop a script from navigating the whole page
  away, which the person would see; Miradhana loads no third-party scripts.
- The server rejects any upload containing a PAN-shaped string
  (`[A-Z]{5}[0-9]{4}[A-Z]`) or an e-mail address, and any field it doesn't
  expect.

## Checks

- Unit: `scripts/test-cas.ts` (parsing, wrapped names, several folios,
  zero-unit rows, remainder by folio and by ISIN, validation).
- Feature: `scripts/agents/features/cas.py` builds a password-protected fake
  CAS with a fake PAN, name and e-mail, reads it on Settings at both widths,
  checks the preview's funds, units and "already at" marks, that the page
  sends a strict CSP, and that **no request leaves the page carrying the PAN,
  name, e-mail, phone, password or PDF bytes**. On the public demo it checks
  Save is off; with the built-in database it saves and checks that only the
  new fund gained a CAS part (the fund already at Zerodha didn't), then that
  the server refuses an upload carrying a PAN.
- The loop caught one bug on the way: saving an upload dropped the holdings of
  brokers with no stored connection (the demo's, or Zerodha holdings pushed
  with the sync token). `saveConsolidated` now keeps every broker's last saved
  holdings until it is disconnected.

## Open questions

- Summary CAS (one table, no transactions) and NSDL/CDSL demat CAS: not read
  yet; demat mutual funds show up at the broker instead.
- A nonce-based `script-src` would also block inline scripts; it needs every
  page rendered per request, so it's left for later.
