/* Unit tests for src/lib/fundData.ts. mfapi.in answers are built here (no network), in the shape its documentation gives. */
import { dayOneReturn, looksLikeIsin, navOnOrBefore, navSeries, parseMfapiDate, parseSchemeHistory, parseSearchResults, rankCandidates, schemeMatchesIsin, searchQueryFor, trailingReturns, type NavPoint } from "../src/lib/fundData";
import type { PlanningOrder } from "../src/lib/planning";

let pass = 0;
let fail = 0;
const ok = (condition: boolean, message: string) => {
  if (condition) pass++;
  else fail++;
  console.log(condition ? "✓" : "✗", message);
};
const near = (actual: number | null, expected: number, tolerance = 0.01) => actual != null && Math.abs(actual - expected) <= tolerance;

/** An mfapi.in /mf/{code} answer: newest first, DD-MM-YYYY dates, NAVs as text. */
function schemeAnswer(points: [date: string, nav: number][]) {
  return {
    meta: { fund_house: "Example AMC", scheme_type: "Open Ended Schemes", scheme_category: "Equity Scheme - Flexi Cap Fund", scheme_code: 122639, scheme_name: "Example Flexi Cap Fund - Direct Plan - Growth", isin_growth: "inf879o01027", isin_div_reinvestment: null },
    data: [...points].reverse().map(([date, nav]) => ({ date: `${date.slice(8, 10)}-${date.slice(5, 7)}-${date.slice(0, 4)}`, nav: nav.toFixed(5) })),
    status: "SUCCESS",
  };
}

// ---------------------------------------------------------------- reading answers
ok(parseMfapiDate("26-10-2024") === "2024-10-26" && parseMfapiDate("31-02-2024") === null && parseMfapiDate("2024-10-26") === null, "parseMfapiDate: DD-MM-YYYY only, real dates only");
const history = parseSchemeHistory({ ...schemeAnswer([["2024-01-01", 10], ["2024-01-02", 11]]), data: [{ date: "02-01-2024", nav: "11.00000" }, { date: "02-01-2024", nav: "99" }, { date: "bad", nav: "1" }, { date: "01-01-2024", nav: "10.00000" }, { date: "03-01-2024", nav: "0" }] });
ok(history?.navs.length === 2 && history.navs[0].date === "2024-01-01" && history.navs[1].nav === 11, "parseSchemeHistory: oldest first, one per date, bad rows dropped");
ok(history?.meta.schemeCode === 122639 && history.meta.isinGrowth === "INF879O01027" && history.meta.isinReinvestment === null, "parseSchemeHistory: meta read, ISIN upper-cased");
ok(parseSchemeHistory({ status: "SUCCESS", data: [] }) === null && parseSchemeHistory("nope") === null && parseSchemeHistory({ meta: {}, data: [] }) === null, "parseSchemeHistory: not a scheme → null");
const search = parseSearchResults([{ schemeCode: 1, schemeName: "A" }, { schemeCode: "x", schemeName: "B" }, { schemeCode: 3 }, { schemeCode: 4, schemeName: "D" }]);
ok(search.length === 2 && search[1].schemeCode === 4, "parseSearchResults: rows without a code or name dropped");
ok(parseSearchResults({ error: "x" }).length === 0, "parseSearchResults: not a list → none");

// ---------------------------------------------------------------- matching a fund to its scheme
ok(history != null && schemeMatchesIsin(history.meta, "INF879O01027") && !schemeMatchesIsin(history.meta, "INF000000000"), "schemeMatchesIsin: growth ISIN");
ok(looksLikeIsin("INF879O01027") && !looksLikeIsin("PPFAS"), "looksLikeIsin: Indian fund ISINs");
ok(searchQueryFor("PARAG PARIKH FLEXI CAP FUND - DIRECT PLAN") === "PARAG PARIKH FLEXI CAP", "searchQueryFor: plan and common words dropped");
const ranked = rankCandidates(
  [
    { schemeCode: 1, schemeName: "Parag Parikh Flexi Cap Fund - Regular Plan - Growth" },
    { schemeCode: 2, schemeName: "Parag Parikh Flexi Cap Fund - Direct Plan - IDCW" },
    { schemeCode: 3, schemeName: "Parag Parikh Flexi Cap Fund - Direct Plan - Growth" },
    { schemeCode: 4, schemeName: "Parag Parikh Tax Saver Fund - Direct Plan - Growth" },
  ],
  "PARAG PARIKH FLEXI CAP FUND - DIRECT PLAN",
);
ok(ranked[0].schemeCode === 3 && ranked.at(-1)?.schemeCode !== 3, "rankCandidates: Direct Growth with the same name first");

// ---------------------------------------------------------------- returns
// Daily NAVs for 6 years growing 10% a year, weekends skipped.
const navs: NavPoint[] = [];
for (let time = Date.UTC(2020, 11, 16); time <= Date.UTC(2026, 11, 16); time += 864e5) {
  const date = new Date(time);
  if (date.getUTCDay() === 0 || date.getUTCDay() === 6) continue;
  navs.push({ date: date.toISOString().slice(0, 10), nav: 10 * Math.pow(1.1, (time - Date.UTC(2020, 11, 16)) / (365.25 * 864e5)) });
}
ok(navOnOrBefore(navs, "2026-12-13")?.date === "2026-12-11", "navOnOrBefore: a Sunday takes Friday's NAV");
ok(navOnOrBefore(navs, "2019-01-01") === null, "navOnOrBefore: nothing before the first NAV");
const trailing = trailingReturns(navs);
ok(near(trailing[0].percent, 10, 0.1) && near(trailing[1].percent, 10, 0.1) && near(trailing[2].percent, 10, 0.1), "trailingReturns: 10% a year over 1, 3 and 5 years");
const young = trailingReturns(navs.filter((point) => point.date >= "2024-06-01"));
ok(young[0].percent != null && young[1].percent === null && young[2].percent === null, "trailingReturns: no 3- or 5-year figure for a 2½-year-old fund");
ok(trailingReturns([]).every((period) => period.percent === null), "trailingReturns: no history, no figures");
const oneYear = navSeries(navs, "1Y");
ok(oneYear.length <= 260 && oneYear[0].date >= "2025-12-16" && oneYear.at(-1)?.date === "2026-12-16", "navSeries: one year, ending on the latest NAV");
const all = navSeries(navs, "MAX", 100);
ok(all.length === 100 && all[0].date === navs[0].date && all.at(-1)?.date === navs.at(-1)?.date, "navSeries: thinned evenly, first and last kept");

// ---------------------------------------------------------------- XIRR from day one
const order = (fields: Partial<PlanningOrder>): PlanningOrder => ({ fund_id: "F1", fund: "Fund", transaction_type: "BUY", is_sip: true, status: "COMPLETE", units: 100, amount: 1000, traded_on: "2025-12-16", ...fields });
const today = new Date(2026, 11, 16);
const single = dayOneReturn([order({})], { id: "F1", units: 100, current: 1100 }, today);
ok(near(single.xirr, 0.1, 0.002) && single.since === "2025-12-16" && single.reason === null, "dayOneReturn: ₹1,000 → ₹1,100 in a year is about 10%");
ok(dayOneReturn([order({})], { id: "F1", units: 150, current: 1650 }, today).reason === "unknown-units", "dayOneReturn: units bought before the saved orders → no figure");
ok(dayOneReturn([], { id: "F1", units: 100, current: 1100 }, today).reason === "no-orders", "dayOneReturn: no saved orders");
ok(dayOneReturn([order({ traded_on: "2026-11-01" })], { id: "F1", units: 100, current: 1010 }, today).reason === "too-short", "dayOneReturn: under 90 days → no figure yet");
const withSale = dayOneReturn([order({}), order({ traded_on: "2026-06-16", transaction_type: "SELL", units: 50, amount: 525 }), order({ fund_id: "F2" })], { id: "F1", units: 50, current: 550 }, today);
ok(withSale.reason === null && withSale.takenOut === 525 && withSale.putIn === 1000 && withSale.xirr != null && withSale.xirr > 0.05, "dayOneReturn: a sale is money out; other funds' orders ignored");

console.log(`\n${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
