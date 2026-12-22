/* Unit tests for src/lib/cas.ts: reading fund rows out of a CAS's text, working out what connected brokers already count, and the server's check of an upload. All data is made up. */
import { casRemainder, normalizeFolio, parseCasLines, validateCasUpload, type CasFund } from "../src/lib/cas";
import type { Holding } from "../src/lib/types";

let pass = 0;
let fail = 0;
const ok = (condition: boolean, message: string) => {
  if (condition) pass++;
  else fail++;
  console.log(condition ? "✓" : "✗", message);
};

const FAKE_PAN = "ABCDE1234F";
const FAKE_NAME = "ASHA TESTPERSON";

// A detailed CAMS-style statement, as readPdfLines gives it (pieces on a line joined by three spaces).
const camsLines = [
  "Consolidated Account Statement",
  "01-Jan-2026 To 18-Dec-2026",
  "Email Id: cas.person@example.com",
  FAKE_NAME,
  "12 EXAMPLE ROAD, TESTNAGAR 400001",
  `PAN: ${FAKE_PAN}`,
  "BANYAN Mutual Fund",
  `Folio No: 9900112 / 0   PAN: ${FAKE_PAN}   KYC: OK  PAN: OK`,
  FAKE_NAME,
  "B205RG-BANYAN ELSS TAX SAVER FUND - DIRECT PLAN (Non-Demat) - ISIN: INF000DEMO03(Advisor: DIRECT)   Registrar : CAMS",
  "Opening Unit Balance: 0.000",
  "05-Jan-2026   Purchase - via Internet   1,200.00   10.000   120.0000   10.000",
  "Closing Unit Balance: 10.000   NAV on 18-Dec-2026: INR 130.0000   Total Cost Value: 1,200.00   Market Value on 18-Dec-2026: INR 1,300.00",
  "MEADOW Mutual Fund",
  `Folio No: 7654321   PAN: ${FAKE_PAN}   KYC: OK  PAN: OK`,
  FAKE_NAME,
  "M110-MEADOW LIQUID FUND - DIRECT PLAN - GROWTH",
  "- ISIN: INF000DEMO09(Advisor: DIRECT)   Registrar : KFINTECH",
  "Opening Unit Balance: 0.000",
  "Closing Unit Balance: 25.500   NAV on 18-Dec-2026: INR 2,400.0000   Total Cost Value: 58,000.00   Market Value on 18-Dec-2026: INR 61,200.00",
  "M220-MEADOW SHORT TERM FUND - DIRECT PLAN - ISIN: INF000DEMO10(Advisor: DIRECT)   Registrar : KFINTECH",
  "Closing Unit Balance: 0.000   NAV on 18-Dec-2026: INR 1,250.0000   Total Cost Value: 0.00   Market Value on 18-Dec-2026: INR 0.00",
  "Page 1 of 1",
];

// --- parsing
const parsed = parseCasLines(camsLines);
ok(parsed.funds.length === 2, "parseCasLines: two funds with units; the redeemed one (0 units) is dropped");
const banyan = parsed.funds.find((fund) => fund.isin === "INF000DEMO03");
const meadow = parsed.funds.find((fund) => fund.isin === "INF000DEMO09");
ok(banyan?.name === "BANYAN ELSS TAX SAVER FUND - DIRECT PLAN" && banyan.folio === "9900112/0" && banyan.units === 10 && banyan.invested === 1200 && banyan.current === 1300, "parseCasLines: name without scheme code or (Non-Demat), folio without spaces, units, cost and value");
ok(meadow?.name === "MEADOW LIQUID FUND - DIRECT PLAN - GROWTH" && meadow.folio === "7654321" && meadow.units === 25.5 && meadow.invested === 58000 && meadow.current === 61200, "parseCasLines: a name that wrapped above its ISIN line is joined back; Indian digit grouping read");
ok(parsed.asOf === "2026-12-18", "parseCasLines: the statement's value date");
const everything = JSON.stringify(parsed);
ok(!everything.includes(FAKE_PAN) && !everything.includes(FAKE_NAME) && !everything.includes("example.com") && !everything.includes("EXAMPLE ROAD") && !everything.includes("Purchase"), "parseCasLines: no PAN, name, e-mail, address or transaction in what it returns");
ok(Object.keys(parsed.funds[0]).sort().join() === "current,folio,invested,isin,name,units", "parseCasLines: each fund has exactly the six fields that may leave the browser");

const kfintech = parseCasLines([
  `Folio No: 4455 / 66   PAN: ${FAKE_PAN}`,
  `${FAKE_NAME}`,
  "L49G - KESTREL FLEXICAP FUND - DIRECT GROWTH - ISIN: INF000DEMO21",
  "Closing Unit Balance: 1,234.567   NAV on 17-Dec-2026: INR 80.1200   Cost Value: 90,000.00",
  "Valuation on 17-Dec-2026: INR 98,913.51",
]);
ok(kfintech.funds.length === 1 && kfintech.funds[0].name === "KESTREL FLEXICAP FUND - DIRECT GROWTH" && kfintech.funds[0].units === 1234.567 && kfintech.funds[0].invested === 90000 && kfintech.funds[0].current === 98913.51 && kfintech.funds[0].folio === "4455/66", "parseCasLines: KFintech wording (Cost Value, Valuation on) and values wrapped onto the next line");

const navOnly = parseCasLines(["Folio No: 1", "Z1-ZEPHYR GILT FUND - ISIN: INF000DEMO22", "Closing Unit Balance: 100.000   NAV on 01-Dec-2026: INR 12.5000"]);
ok(navOnly.funds[0]?.current === 1250 && navOnly.funds[0]?.invested === 1250 && navOnly.problems.some((problem) => problem.includes("no cost value")), "parseCasLines: value from units × NAV when there's no market value; a missing cost is reported");

const twoFolios = parseCasLines([
  "Folio No: 111",
  "A1-ALDER INDEX FUND - ISIN: INF000DEMO23",
  "Closing Unit Balance: 5.000   Total Cost Value: 500.00   Market Value on 18-Dec-2026: INR 600.00",
  "Folio No: 222",
  "A1-ALDER INDEX FUND - ISIN: INF000DEMO23",
  "Closing Unit Balance: 15.000   Total Cost Value: 1,500.00   Market Value on 18-Dec-2026: INR 1,800.00",
]);
ok(twoFolios.funds.length === 2 && twoFolios.funds.map((fund) => fund.folio).join() === "111,222", "parseCasLines: the same fund in two folios stays two rows");

ok(parseCasLines([]).problems[0]?.includes("no text"), "parseCasLines: a scanned PDF with no text says so");
ok(parseCasLines(["Salary slip for December", "Basic 50,000"]).problems[0]?.includes("doesn't look like a CAS"), "parseCasLines: a PDF that isn't a CAS says so");
ok(parseCasLines(["Folio No: 1", "A1-ALDER INDEX FUND - ISIN: INF000DEMO23", "Opening Unit Balance: 0.000"]).problems.some((problem) => problem.includes("closing balance")), "parseCasLines: a scheme with no closing balance is reported");
const hidden = parseCasLines([`Folio No: 1`, `A1-${FAKE_PAN} ALDER FUND - ISIN: INF000DEMO23`, "Closing Unit Balance: 1.000   Total Cost Value: 1.00   Market Value on 18-Dec-2026: INR 1.00"]);
ok(!JSON.stringify(hidden).includes(FAKE_PAN), "parseCasLines: a PAN that strays into a scheme line is taken out of the name");
ok(normalizeFolio(" 12 34 / 5 ") === "1234/5", "normalizeFolio: spaces removed");

// --- what connected brokers already count
const holding = (id: string, parts: Holding["brokers"], folio = ""): Holding => {
  const units = (parts ?? []).reduce((sum, part) => sum + part.units, 0);
  const invested = (parts ?? []).reduce((sum, part) => sum + part.invested, 0);
  const current = (parts ?? []).reduce((sum, part) => sum + part.current, 0);
  return { id, name: id, folio, category: "Equity", units, avgNav: invested / units, lastNav: current / units, invested, current, brokers: parts };
};
const casFund = (isin: string, folio: string, units: number, invested: number, current: number): CasFund => ({ isin, name: `Fund ${isin}`, folio, units, invested, current });

const portfolio = [
  holding("INF000DEMO03", [{ broker: "zerodha", units: 3000, invested: 300000, current: 330000 }]),
  holding("INF000DEMO01", [
    { broker: "zerodha", units: 6, invested: 600, current: 660 },
    { broker: "groww", units: 4, invested: 400, current: 440 },
  ]),
  holding("INF000DEMO30", [{ broker: "zerodha", units: 50, invested: 5000, current: 5500 }], "8800/1"),
  holding("INF000DEMO40", [{ broker: "cas", units: 99, invested: 9900, current: 9999 }]),
];
const remainder = casRemainder(
  [
    casFund("INF000DEMO03", "9900112/0", 10, 1200, 1300),
    { ...casFund("INF000DEMO09", "7654321", 25.5, 58000, 61200), name: "MEADOW LIQUID FUND - DIRECT PLAN" },
    casFund("INF000DEMO01", "555", 15, 1500, 1650),
    casFund("INF000DEMO30", "8800/1", 50, 5000, 5500),
    casFund("INF000DEMO30", "9900/2", 20, 2000, 2200),
    casFund("INF000DEMO40", "777", 30, 3000, 3300),
  ],
  portfolio,
);
const rowFor = (isin: string, folio: string) => remainder.rows.find((row) => row.fund.isin === isin && row.fund.folio === folio)!;
ok(rowFor("INF000DEMO03", "9900112/0").adds.units === 0 && rowFor("INF000DEMO03", "9900112/0").alreadyAt.join() === "zerodha", "casRemainder: a fund a broker holds more of adds nothing and says where it is");
ok(rowFor("INF000DEMO09", "7654321").adds.units === 25.5 && rowFor("INF000DEMO09", "7654321").adds.current === 61200 && !rowFor("INF000DEMO09", "7654321").alreadyAt.length, "casRemainder: a fund no broker holds is added whole");
const partly = rowFor("INF000DEMO01", "555");
ok(partly.adds.units === 5 && partly.adds.invested === 500 && partly.adds.current === 550 && partly.alreadyAt.join() === "zerodha,groww", "casRemainder: units already at brokers are taken off; cost and value scale the same way");
ok(rowFor("INF000DEMO30", "8800/1").adds.units === 0 && rowFor("INF000DEMO30", "9900/2").adds.units === 20, "casRemainder: a folio a broker reports is left out whole; the fund's other folio is added");
ok(rowFor("INF000DEMO40", "777").adds.units === 30, "casRemainder: holdings from an earlier CAS don't count against the new one");
const saved = new Map(remainder.funds.map((fund) => [fund.id, fund]));
ok(!saved.has("INF000DEMO03") && saved.get("INF000DEMO09")?.units === 25.5 && saved.get("INF000DEMO01")?.units === 5 && saved.get("INF000DEMO30")?.units === 20 && saved.get("INF000DEMO40")?.units === 30, "casRemainder: one holding per ISIN, only for what's added");
ok(saved.get("INF000DEMO09")?.avgNav === 58000 / 25.5 && saved.get("INF000DEMO09")?.lastNav === 61200 / 25.5 && saved.get("INF000DEMO09")?.category === "Debt", "casRemainder: NAVs from cost and value; category from the fund's name (liquid → Debt)");

// --- the server's check
const goodBody = JSON.stringify({ broker: "cas", funds: [casFund("INF000DEMO09", "7654 321", 25.5, 58000, 61200)] });
const good = validateCasUpload(goodBody);
ok("funds" in good && good.funds.length === 1 && good.funds[0].folio === "7654321", "validateCasUpload: a clean upload passes, folio normalised");
const refused = (body: unknown, words: string) => {
  const answer = validateCasUpload(typeof body === "string" ? body : JSON.stringify(body));
  return "error" in answer && answer.error.includes(words);
};
ok(refused({ broker: "cas", funds: [{ ...casFund("INF000DEMO09", "1", 1, 1, 1), name: `Fund for ${FAKE_PAN}` }] }, "PAN"), "validateCasUpload: anything shaped like a PAN is refused");
ok(refused({ broker: "cas", funds: [{ ...casFund("INF000DEMO09", "1", 1, 1, 1), name: "Fund you@example.com" }] }, "e-mail"), "validateCasUpload: an e-mail address is refused");
ok(refused({ broker: "cas", funds: [{ ...casFund("INF000DEMO09", "1", 1, 1, 1), holder: "someone" }] }, "exactly"), "validateCasUpload: an extra field is refused");
ok(refused({ broker: "cas", funds: [casFund("INF000DEMO09", "1", 1, 1, 1)], statement: "..." }, "Only broker and funds"), "validateCasUpload: an extra top-level field is refused");
ok(refused({ broker: "cas", funds: [casFund("US0000000001", "1", 1, 1, 1)] }, "ISIN"), "validateCasUpload: a non-Indian or malformed ISIN is refused");
ok(refused({ broker: "cas", funds: [casFund("INF000DEMO09", "1", 1, -5, 1)] }, "zero or more"), "validateCasUpload: a negative amount is refused");
ok(refused('{"broker":"cas","funds":[{"isin":"INF000DEMO09","name":"A","folio":"1","units":0,"invested":1,"current":1}]}', "no units"), "validateCasUpload: zero units are refused");
ok(refused({ broker: "cas", funds: [] }, "No funds"), "validateCasUpload: an empty upload is refused");
ok(refused("not json", "JSON"), "validateCasUpload: a body that isn't JSON is refused");
ok(refused({ broker: "angelone", funds: [casFund("INF000DEMO09", "1", 1, 1, 1)] }, "CAS uploads"), "validateCasUpload: only for the cas broker");

console.log(`${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
