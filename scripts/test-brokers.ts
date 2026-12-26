/* Unit tests for src/lib/brokers.ts: the broker registry, holdings tagged with brokers, consolidating a sync, and Settings' connection helpers. */
import { readFileSync } from "node:fs";
import {
  BROKERS,
  connectorCatalog,
  asBrokerId,
  brokerDefinition,
  brokerForSource,
  brokerNames,
  brokerParts,
  brokerRows,
  brokerSplit,
  brokersHeld,
  chosenBroker,
  consolidate,
  demoConnections,
  demoOnly,
  filterByBroker,
  isBrokerId,
  leftOutNote,
  mergeFunds,
  mergeStocks,
  signInPath,
  snapshotRows,
  snapshotSource,
  tagWithBroker,
  tokenStatus,
} from "../src/lib/brokers";
import type { StockHolding } from "../src/lib/portfolioData";
import type { Holding } from "../src/lib/types";

let pass = 0;
let fail = 0;
const ok = (condition: boolean, message: string) => {
  if (condition) pass++;
  else fail++;
  console.log(condition ? "✓" : "✗", message);
};

const fund = (id: string, units: number, invested: number, current: number, extra: Partial<Holding> = {}): Holding => ({ id, name: `Fund ${id}`, folio: "", category: "Equity", units, avgNav: invested / units, lastNav: current / units, invested, current, ...extra });
const stock = (symbol: string, quantity: number, invested: number, current: number): StockHolding => ({ symbol, exchange: "NSE", isin: "", kind: "Stock", quantity, avgPrice: invested / quantity, lastPrice: current / quantity, invested, current, dayChangePct: 0 });

// --- registry
ok(BROKERS.map((broker) => broker.id).join() === "zerodha,groww,indmoney,upstox,fyers,dhan,angelone,cas,manual,demo", "registry lists every broker in Settings order");
ok(BROKERS.filter((broker) => broker.method === "mcp-oauth").map((broker) => broker.id).join() === "zerodha,indmoney,upstox,fyers,dhan" && ["groww", "angelone"].every((id) => BROKERS.find((broker) => broker.id === id)?.method === "upload"), "Zerodha, INDmoney, Upstox, FYERS and Dhan sign in with MCP OAuth; Groww and Angel One upload a file");
ok(isBrokerId("groww") && !isBrokerId("kotak") && asBrokerId("kotak") === "manual" && asBrokerId("angelone") === "angelone", "isBrokerId and asBrokerId: unknown brokers count as manual");
ok(brokerForSource("kite") === "zerodha" && brokerForSource("manual") === "manual" && brokerForSource("demo") === "demo" && brokerForSource(null) === "manual", "brokerForSource: the backfill rule of migration 0010");

// --- tagging and merging
const atZerodha = tagWithBroker([fund("INF1", 100, 10000, 12000, { folio: "111", lastNav: 120 })], "zerodha");
const atGroww = tagWithBroker([fund("INF1", 50, 6000, 6000, { lastNav: 120 })], "groww");
ok(atZerodha[0].brokers?.length === 1 && atZerodha[0].brokers[0].broker === "zerodha" && atZerodha[0].brokers[0].units === 100, "tagWithBroker: one part with the holding's own numbers");
const merged = mergeFunds([...atZerodha, ...atGroww]);
ok(merged.length === 1 && merged[0].units === 150 && merged[0].invested === 16000 && merged[0].current === 18000, "mergeFunds: the same scheme at two brokers is one fund whose totals add both");
ok(merged[0].brokers?.map((part) => `${part.broker}:${part.units}`).join() === "zerodha:100,groww:50", "mergeFunds: each broker keeps its own part, in registry order");
ok(Math.abs(merged[0].avgNav - 16000 / 150) < 1e-9 && merged[0].lastNav === 120 && merged[0].folio === "111", "mergeFunds: average NAV worked out again, latest NAV and folio kept");
ok(mergeFunds([fund("INF1", 10, 1000, 1100), fund("INF1", 5, 500, 550)], "manual")[0].brokers?.length === 1, "mergeFunds: two parts from the same broker add into one");
ok(brokerParts(fund("INF9", 1, 10, 11), "zerodha")[0].broker === "zerodha", "brokerParts: an untagged holding sits at the fallback broker");
const stocks = mergeStocks([...tagWithBroker([stock("INFY", 6, 9000, 9600)], "zerodha"), ...tagWithBroker([stock("INFY", 4, 6400, 6400), stock("ITC", 10, 4300, 4100)], "angelone")]);
ok(stocks.length === 2 && stocks[0].quantity === 10 && stocks[0].invested === 15400 && stocks[0].brokers?.map((part) => part.broker).join() === "zerodha,angelone", "mergeStocks: same symbol at two brokers adds up");

// --- filter and split
const groww = filterByBroker(merged, "groww");
ok(groww.length === 1 && groww[0].units === 50 && groww[0].invested === 6000 && groww[0].brokers?.length === 1, "filterByBroker: each holding cut down to that broker's part");
ok(filterByBroker(stocks, "groww").length === 0 && filterByBroker(stocks, "all").length === 2 && filterByBroker(stocks, "angelone").length === 2, "filterByBroker: nothing held there, all, and both stocks at Angel One");
ok(brokersHeld([...merged, ...stocks]).join() === "zerodha,groww,angelone", "brokersHeld: every broker that holds something, in registry order");
const split = brokerSplit([...merged, ...stocks]);
ok(split.map((share) => share.broker).join() === "zerodha,angelone,groww" && split[0].current === 12000 + 9600 && split[0].holdings === 2, "brokerSplit: worth per broker, largest first, with holdings counted");
ok(Math.abs(split.reduce((sum, share) => sum + share.share, 0) - 100) < 1e-9 && split[0].label === "Zerodha", "brokerSplit: shares add up to 100% and carry labels");
ok(brokerSplit([]).length === 0, "brokerSplit: nothing held, no shares");

// --- consolidating a sync
const saved = { funds: mergeFunds([...atZerodha, ...atGroww, ...tagWithBroker([fund("DEMO", 1, 100, 100)], "demo"), ...tagWithBroker([fund("MAN", 2, 200, 220)], "manual")]), stocks };
const afterZerodha = consolidate(saved, [{ broker: "zerodha", funds: [fund("INF1", 110, 11000, 13200)], stocks: [] }], ["zerodha", "groww", "angelone", "manual"]);
const inf1 = afterZerodha.funds.find((holding) => holding.id === "INF1");
ok(inf1?.units === 160 && inf1.brokers?.find((part) => part.broker === "groww")?.units === 50, "consolidate: a fresh Zerodha read replaces Zerodha's part and keeps Groww's");
ok(!afterZerodha.stocks.some((holding) => holding.brokers?.some((part) => part.broker === "zerodha")) && afterZerodha.stocks.length === 2, "consolidate: Zerodha's stocks gone from the read are sold; Angel One's stay");
ok(!afterZerodha.funds.some((holding) => holding.id === "DEMO") && afterZerodha.funds.some((holding) => holding.id === "MAN"), "consolidate: demo holdings drop out, manual entries stay");
const disconnected = consolidate(saved, [], ["zerodha", "manual"]);
ok(disconnected.stocks.length === 1 && disconnected.stocks[0].symbol === "INFY" && disconnected.stocks[0].quantity === 6, "consolidate with no reads: a disconnected broker's holdings drop out");
const twoReads = consolidate({ funds: [], stocks: [] }, [{ broker: "groww", funds: [], stocks: [stock("TCS", 1, 3000, 3100)] }, { broker: "groww", funds: [], stocks: [stock("TCS", 2, 6000, 6200)] }], []);
ok(twoReads.stocks.length === 1 && twoReads.stocks[0].quantity === 3 && twoReads.stocks[0].brokers?.length === 1, "consolidate: two reads from one broker add up into one part");
// --- a file that names the company where Zerodha gives the ticker
const withIsinOf = (holding: StockHolding, isin: string): StockHolding => ({ ...holding, isin });
const tickerRead = { broker: "zerodha" as const, funds: [], stocks: [withIsinOf(stock("HDFCBANK", 10, 15000, 16000), "INE040A01034")] };
const nameRead = { broker: "groww" as const, funds: [], stocks: [withIsinOf(stock("HDFCBANKLTD", 5, 7000, 8000), "INE040A01034"), withIsinOf(stock("ITCLTD", 2, 800, 900), "INE154A01025")] };
const isOneStock = (portfolio: ReturnType<typeof consolidate>) => {
  const bank = portfolio.stocks.filter((holding) => holding.isin === "INE040A01034");
  return bank.length === 1 && bank[0].symbol === "HDFCBANK" && bank[0].quantity === 15 && bank[0].brokers?.map((part) => `${part.broker}:${part.units}`).sort().join() === "groww:5,zerodha:10";
};
const growwAfterZerodha = consolidate(consolidate({ funds: [], stocks: [] }, [tickerRead], []), [nameRead], ["zerodha", "groww"]);
const zerodhaAfterGroww = consolidate(consolidate({ funds: [], stocks: [] }, [nameRead], []), [tickerRead], ["zerodha", "groww"]);
ok(isOneStock(growwAfterZerodha) && isOneStock(zerodhaAfterGroww), "consolidate: a stock Groww's file names in full and Zerodha by ticker is one stock, by ISIN, whichever came first");
ok(growwAfterZerodha.stocks.some((holding) => holding.symbol === "ITCLTD") && growwAfterZerodha.stocks.length === 2, "consolidate: a stock held only at Groww keeps the file's name");
const longTicker = consolidate({ funds: [], stocks: [] }, [{ ...tickerRead, stocks: [withIsinOf(stock("BAJAJ-AUTO", 1, 9000, 9100), "INE917I01010")] }, { ...nameRead, stocks: [withIsinOf(stock("BAJAJAUTO", 1, 9000, 9100), "INE917I01010")] }], []);
ok(longTicker.stocks.length === 1 && longTicker.stocks[0].symbol === "BAJAJ-AUTO", "consolidate: Zerodha's symbol wins even when it is longer");
// --- counting a broker that shows linked accounts (INDmoney) once
const withIsin = (holding: StockHolding, isin: string): StockHolding => ({ ...holding, isin });
const zerodhaRead = { broker: "zerodha" as const, funds: [fund("INF1", 100, 10000, 12000)], stocks: [withIsin(stock("INFY", 10, 15000, 16000), "INE009A01021")] };
const linkedFromZerodha = { broker: "indmoney" as const, funds: [], stocks: [stock("ITC", 5, 2000, 2200)], linked: [{ from: "zerodha" as const, funds: [fund("INF1", 100, 10000, 12000)], stocks: [withIsin(stock("INFY", 10, 15000, 16000), "INE009A01021")] }] };
const bothRead = consolidate({ funds: [], stocks: [] }, [zerodhaRead, linkedFromZerodha], []);
const infyOnce = bothRead.stocks.find((holding) => holding.symbol === "INFY");
ok(infyOnce?.quantity === 10 && infyOnce.brokers?.length === 1 && infyOnce.brokers[0].broker === "zerodha" && bothRead.funds[0].units === 100, "consolidate: what INDmoney says is linked from Zerodha is counted once, under Zerodha, when Zerodha is read too");
ok(bothRead.stocks.find((holding) => holding.symbol === "ITC")?.brokers?.[0].broker === "indmoney" && bothRead.leftOut.length === 2 && bothRead.leftOut.every((item) => item.broker === "indmoney" && item.from === "zerodha"), "consolidate: INDmoney's own holdings stay; the two linked ones come back in leftOut");
const zerodhaSaved = { funds: [], stocks: tagWithBroker([withIsin(stock("INFY", 10, 15000, 16000), "INE009A01021")], "zerodha") };
const keptZerodha = consolidate(zerodhaSaved, [linkedFromZerodha], ["zerodha", "manual"]);
ok(keptZerodha.stocks.find((holding) => holding.symbol === "INFY")?.quantity === 10 && keptZerodha.funds.length === 0 && keptZerodha.leftOut.length === 2, "consolidate: Zerodha's saved holdings (signed out, not read) still win over INDmoney's linked copy");
const noZerodha = consolidate({ funds: [], stocks: [] }, [linkedFromZerodha], ["zerodha", "manual"]);
ok(noZerodha.stocks.find((holding) => holding.symbol === "INFY")?.brokers?.[0].broker === "indmoney" && noZerodha.funds[0]?.units === 100 && noZerodha.leftOut.length === 0, "consolidate: with Zerodha not connected and nothing saved there, INDmoney's linked holdings count under INDmoney");
const unsureRead = { broker: "indmoney" as const, funds: [], stocks: [], unsure: { funds: [fund("INF1", 40, 4000, 4800), fund("INF9", 3, 300, 330)], stocks: [withIsin(stock("INFOSYS", 10, 15000, 16000), "INE009A01021"), stock("TCS", 2, 6000, 6400)] } };
const doubtful = consolidate({ funds: [], stocks: [] }, [zerodhaRead, unsureRead], []);
ok(doubtful.funds.find((holding) => holding.id === "INF1")?.units === 100 && doubtful.funds.find((holding) => holding.id === "INF9")?.brokers?.[0].broker === "indmoney", "consolidate: an unplaced fund Zerodha also holds is left out; one it doesn't hold counts under INDmoney");
ok(!doubtful.stocks.some((holding) => holding.symbol === "INFOSYS") && doubtful.stocks.find((holding) => holding.symbol === "INFY")?.quantity === 10 && doubtful.stocks.some((holding) => holding.symbol === "TCS"), "consolidate: an unplaced stock matching Zerodha's by ISIN (different symbol) is left out, the direct row kept");
ok(doubtful.leftOut.map((item) => `${item.from}:${item.name}`).join() === "null:Fund INF1,null:INFOSYS", "consolidate: doubtful rows come back in leftOut with no broker");
const aloneUnsure = consolidate({ funds: [], stocks: [] }, [unsureRead], []);
ok(aloneUnsure.leftOut.length === 0 && aloneUnsure.stocks.length === 2 && aloneUnsure.funds.length === 2, "consolidate: with no direct broker, INDmoney's unplaced holdings all count");
ok(leftOutNote(bothRead.leftOut, "indmoney") === "2 holdings from your linked Zerodha account are counted under Zerodha, not twice.", "leftOutNote: linked holdings counted at the direct broker");
ok(leftOutNote(doubtful.leftOut, "indmoney") === "Left out 2 holdings a broker you connected directly also holds (Fund INF1, INFOSYS), because INDmoney didn't say which account they are in.", "leftOutNote: doubtful holdings named");
const many = ["A", "B", "C", "D", "E"].map((name) => ({ broker: "indmoney" as const, from: null, name }));
ok(leftOutNote(many, "indmoney").includes("(A, B, C and 2 more)") && leftOutNote(many, "zerodha") === "" && leftOutNote([], "indmoney") === "", "leftOutNote: three names then a count; nothing for another broker or nothing left out");
ok(BROKERS.filter((broker) => broker.showsLinkedAccounts).map((broker) => broker.id).join() === "indmoney", "registry: only INDmoney shows linked accounts");

ok(snapshotSource([{ broker: "zerodha", funds: [], stocks: [] }]) === "kite" && snapshotSource([{ broker: "manual", funds: [], stocks: [] }]) === "manual" && snapshotSource([{ broker: "zerodha", funds: [], stocks: [] }, { broker: "groww", funds: [], stocks: [] }]) === "brokers", "snapshotSource");
const rows = snapshotRows(merged[0], { id: "INF1", units: 0, invested: 0, current: 0 }, "manual");
ok(rows.length === 2 && rows[0].broker === "zerodha" && rows[0].units === 100 && rows[1].broker === "groww" && rows[1].invested === 6000, "snapshotRows: one database row per broker part");

// --- connections
const now = new Date("2026-12-18T10:00:00Z");
ok(tokenStatus({ hasToken: true, expiresAt: null, saved: "connected" }, now) === "connected" && tokenStatus({ hasToken: true, expiresAt: "2026-12-18T09:00:00Z", saved: "connected" }, now) === "expired", "tokenStatus: no expiry means valid until refused; past expiry is expired");
ok(tokenStatus({ hasToken: false, expiresAt: null, saved: null }, now) === "expired" && tokenStatus({ hasToken: true, expiresAt: null, saved: "no-holdings-tool" }, now) === "no-holdings-tool", "tokenStatus: no token, and a saved missing-tool status");
ok(demoOnly(["demo"]) && !demoOnly(["demo", "manual"]) && !demoOnly([]), "demoOnly: only the demo source on");
const demoCatalog = connectorCatalog(["demo"], ["demo-zerodha", "demo-groww"]);
ok(demoCatalog.map((connector) => connector.id).join() === "zerodha-mcp,zerodha-app,groww,indmoney,upstox,fyers,dhan,angelone,cas", "connectorCatalog: lists all nine connectors, in order, whatever the install");
ok(demoCatalog.map((connector) => `${connector.id}:${connector.disabled}`).join() === "zerodha-mcp:true,zerodha-app:true,groww:true,indmoney:true,upstox:true,fyers:true,dhan:true,angelone:true,cas:false", "connectorCatalog: the public demo disables every connector except the CAS (read in the browser)");
ok(demoCatalog.filter((connector) => connector.on).map((connector) => connector.id).join() === "cas", "connectorCatalog: on the demo only the CAS counts as on (people can try it there)");
ok(demoCatalog.every((connector) => !connector.connected), "connectorCatalog: made-up demo connections don't mark a connector connected (nothing can connect on the demo)");
const ownCatalog = connectorCatalog(["kite", "manual"], ["zerodha-app", "cas"]);
ok(ownCatalog.filter((connector) => connector.on).map((connector) => connector.id).join() === "zerodha-app,groww,angelone,cas", "connectorCatalog: on follows the data sources; CAS, Groww and Angel One come with manual");
ok(ownCatalog.every((connector) => !connector.disabled), "connectorCatalog: nothing is disabled outside the demo");
ok(ownCatalog.filter((connector) => connector.connected).map((connector) => connector.id).join() === "zerodha-app,cas", "connectorCatalog: connected matches the connection id it makes");
const ready = { demo: false, database: true, encryption: true, needsMigration: false };
const rowsFor = (sources: Parameters<typeof connectorCatalog>[0], connected: string[], readiness = ready) =>
  brokerRows(connectorCatalog(sources, connected), readiness);
const actionsOf = (rows: ReturnType<typeof brokerRows>) => rows.map((row) => `${row.broker}:${row.connect.kind}${row.connect.kind === "blocked" ? `/${row.connect.reason}` : ""}`).join();
const everyBroker = rowsFor(["demo", "manual", "kite-mcp", "indmoney-mcp", "upstox-mcp", "fyers-mcp", "dhan-mcp"], []);
ok(everyBroker.map((row) => row.broker).join() === "zerodha,groww,indmoney,upstox,fyers,dhan,angelone,cas", "brokerRows: one row per broker, the CAS last");
ok(actionsOf(everyBroker) === "zerodha:sign-in,groww:upload,indmoney:sign-in,upstox:sign-in,fyers:sign-in,dhan:sign-in,angelone:upload,cas:upload", "brokerRows: with the database and key ready, Connect signs in to Zerodha, INDmoney, Upstox, FYERS and Dhan, and opens the upload for Groww, Angel One and the CAS");
ok(everyBroker[0]?.connect.kind === "sign-in" && everyBroker[0].connect.href === signInPath({ id: "zerodha-mcp", broker: "zerodha" }) && signInPath({ id: "zerodha-mcp", broker: "zerodha" }).startsWith("/api/kite-mcp/login?next=%2Fsettings%2Fbrokers") && signInPath({ id: "groww", broker: "groww" }) === "/api/brokers/groww/login?next=%2Fsettings%2Fbrokers" && signInPath({ id: "indmoney", broker: "indmoney" }) === "/api/brokers/indmoney/login?next=%2Fsettings%2Fbrokers", "signInPath: Zerodha's quick connect, Groww and INDmoney sign in and come back to Settings → Brokers");
ok(actionsOf(rowsFor(["demo"], ["demo-zerodha"], { ...ready, demo: true })) === "zerodha:blocked/public-demo,groww:blocked/public-demo,indmoney:blocked/public-demo,upstox:blocked/public-demo,fyers:blocked/public-demo,dhan:blocked/public-demo,angelone:blocked/public-demo,cas:upload", "brokerRows: on the public demo every broker's Connect explains, and the CAS still opens (read in the browser)");
const switchedOff = rowsFor(["demo", "manual"], []);
ok(actionsOf(switchedOff) === "zerodha:blocked/switched-off,groww:upload,indmoney:blocked/switched-off,upstox:blocked/switched-off,fyers:blocked/switched-off,dhan:blocked/switched-off,angelone:upload,cas:upload" && switchedOff[0]?.connect.kind === "blocked" && switchedOff[0].connect.dataSource === "kite-mcp" && switchedOff[2]?.connect.kind === "blocked" && switchedOff[2].connect.dataSource === "indmoney-mcp", "brokerRows: a broker whose data source is off names the key that switches it on");
ok(actionsOf(rowsFor(["manual", "kite-mcp", "indmoney-mcp"], [], { ...ready, encryption: false })) === "zerodha:blocked/needs-setup,groww:upload,indmoney:blocked/needs-setup,upstox:blocked/switched-off,fyers:blocked/switched-off,dhan:blocked/switched-off,angelone:upload,cas:upload", "brokerRows: a sign-in needs the encryption key; uploads don't");
ok(actionsOf(rowsFor(["manual", "kite-mcp", "indmoney-mcp"], [], { ...ready, needsMigration: true })) === "zerodha:sign-in,groww:blocked/needs-migration,indmoney:blocked/needs-migration,upstox:blocked/switched-off,fyers:blocked/switched-off,dhan:blocked/switched-off,angelone:blocked/needs-migration,cas:blocked/needs-migration", "brokerRows: without the brokers migration only Zerodha connects");
const ownApp = rowsFor(["kite", "manual"], ["zerodha-app"]);
ok(ownApp[0]?.connect.kind === "keys" && ownApp[0].connector.id === "zerodha-app" && ownApp[0].connected && ownApp[0].alternative === null, "brokerRows: with only your own Kite app on, Zerodha's Connect opens the keys form");
const both = rowsFor(["kite", "kite-mcp", "manual"], []);
ok(both[0]?.connector.id === "zerodha-mcp" && both[0].alternative?.id === "zerodha-app" && !both[0].connected, "brokerRows: with both on, quick connect leads and your own app is the second way in");
ok(rowsFor(["demo", "manual", "kite-mcp"], ["demo-zerodha", "demo-groww"]).every((row) => !row.connected), "brokerRows: made-up demo connections don't count as connected, so Connect stays");
const demo = demoConnections(brokerSplit([...merged, ...stocks, ...tagWithBroker([fund("X", 1, 1, 1)], "demo")]), "2026-12-05T04:30:00Z");
ok(demo.map((connection) => connection.id).join() === "demo-zerodha,demo-groww,demo-angelone" && demo.every((connection) => !connection.canSync && !connection.canDisconnect && connection.status === "demo"), "demoConnections: one made-up connection per broker held, none can sync or disconnect");


// --- words and filters
ok(brokerNames(["groww", "zerodha"]) === "Zerodha and Groww" && brokerNames(["angelone", "zerodha", "groww", "groww"]) === "Zerodha, Groww and Angel One" && brokerNames(["groww"]) === "Groww" && brokerNames([]) === "", "brokerNames: registry order, joined in words");
ok(chosenBroker("groww", ["zerodha", "groww"]) === "groww" && chosenBroker("angelone", ["zerodha", "groww"]) === "all" && chosenBroker("all", ["zerodha"]) === "all", "chosenBroker: a broker that holds nothing any more reads as all");
ok(BROKERS.every((broker) => broker.color === `var(--b-${broker.id})`) && brokerDefinition("cas").method === "upload", "every broker has its own pill colour variable; the CAS connects by upload");
const styles = readFileSync("src/app/globals.css", "utf8");
ok(BROKERS.every((broker) => (styles.match(new RegExp(`--b-${broker.id}: #`, "g")) ?? []).length === 3 && styles.includes(`.broker-${broker.id} {`)), "every broker's colour is defined in both themes");

console.log(`${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
