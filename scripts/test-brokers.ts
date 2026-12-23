/* Unit tests for src/lib/brokers.ts: the broker registry, holdings tagged with brokers, consolidating a sync, and Settings' connection helpers. */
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
ok(BROKERS.map((broker) => broker.id).join() === "zerodha,groww,angelone,cas,manual,demo", "registry lists every broker in Settings order");
ok(BROKERS.filter((broker) => broker.method === "mcp-oauth").map((broker) => broker.id).join() === "zerodha,groww" && BROKERS.find((broker) => broker.id === "angelone")?.method === "upload", "Zerodha and Groww sign in with MCP OAuth; Angel One uploads a file");
ok(isBrokerId("groww") && !isBrokerId("upstox") && asBrokerId("upstox") === "manual" && asBrokerId("angelone") === "angelone", "isBrokerId and asBrokerId: unknown brokers count as manual");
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
ok(snapshotSource([{ broker: "zerodha", funds: [], stocks: [] }]) === "kite" && snapshotSource([{ broker: "manual", funds: [], stocks: [] }]) === "manual" && snapshotSource([{ broker: "zerodha", funds: [], stocks: [] }, { broker: "groww", funds: [], stocks: [] }]) === "brokers", "snapshotSource");
const rows = snapshotRows(merged[0], { id: "INF1", units: 0, invested: 0, current: 0 }, "manual");
ok(rows.length === 2 && rows[0].broker === "zerodha" && rows[0].units === 100 && rows[1].broker === "groww" && rows[1].invested === 6000, "snapshotRows: one database row per broker part");

// --- connections
const now = new Date("2026-12-18T10:00:00Z");
ok(tokenStatus({ hasToken: true, expiresAt: null, saved: "connected" }, now) === "connected" && tokenStatus({ hasToken: true, expiresAt: "2026-12-18T09:00:00Z", saved: "connected" }, now) === "expired", "tokenStatus: no expiry means valid until refused; past expiry is expired");
ok(tokenStatus({ hasToken: false, expiresAt: null, saved: null }, now) === "expired" && tokenStatus({ hasToken: true, expiresAt: null, saved: "no-holdings-tool" }, now) === "no-holdings-tool", "tokenStatus: no token, and a saved missing-tool status");
ok(demoOnly(["demo"]) && !demoOnly(["demo", "manual"]) && !demoOnly([]), "demoOnly: only the demo source on");
const demoCatalog = connectorCatalog(["demo"], ["demo-zerodha", "demo-groww"]);
ok(demoCatalog.map((connector) => connector.id).join() === "zerodha-mcp,zerodha-app,groww,angelone,cas", "connectorCatalog: lists all five connectors, in order, whatever the install");
ok(demoCatalog.map((connector) => `${connector.id}:${connector.disabled}`).join() === "zerodha-mcp:true,zerodha-app:true,groww:true,angelone:true,cas:false", "connectorCatalog: the public demo disables every connector except the CAS (read in the browser)");
ok(demoCatalog.filter((connector) => connector.on).map((connector) => connector.id).join() === "cas", "connectorCatalog: on the demo only the CAS counts as on (people can try it there)");
ok(demoCatalog.every((connector) => !connector.connected), "connectorCatalog: made-up demo connections don't mark a connector connected (nothing can connect on the demo)");
const ownCatalog = connectorCatalog(["kite", "manual"], ["zerodha-app", "cas"]);
ok(ownCatalog.filter((connector) => connector.on).map((connector) => connector.id).join() === "zerodha-app,angelone,cas", "connectorCatalog: on follows the data sources; CAS and Angel One come with manual");
ok(ownCatalog.every((connector) => !connector.disabled), "connectorCatalog: nothing is disabled outside the demo");
ok(ownCatalog.filter((connector) => connector.connected).map((connector) => connector.id).join() === "zerodha-app,cas", "connectorCatalog: connected matches the connection id it makes");
const ready = { demo: false, database: true, encryption: true, needsMigration: false };
const rowsFor = (sources: Parameters<typeof connectorCatalog>[0], connected: string[], readiness = ready) =>
  brokerRows(connectorCatalog(sources, connected), readiness);
const actionsOf = (rows: ReturnType<typeof brokerRows>) => rows.map((row) => `${row.broker}:${row.connect.kind}${row.connect.kind === "blocked" ? `/${row.connect.reason}` : ""}`).join();
const everyBroker = rowsFor(["demo", "manual", "kite-mcp", "groww-mcp"], []);
ok(everyBroker.map((row) => row.broker).join() === "zerodha,groww,angelone,cas", "brokerRows: one row per broker, Zerodha, Groww, Angel One, then the CAS");
ok(actionsOf(everyBroker) === "zerodha:sign-in,groww:sign-in,angelone:upload,cas:upload", "brokerRows: with the database and key ready, Connect signs in to Zerodha and Groww and opens the upload for Angel One and the CAS");
ok(everyBroker[0]?.connect.kind === "sign-in" && everyBroker[0].connect.href === signInPath({ id: "zerodha-mcp", broker: "zerodha" }) && signInPath({ id: "zerodha-mcp", broker: "zerodha" }).startsWith("/api/kite-mcp/login?next=%2Fsettings%2Fbrokers") && signInPath({ id: "groww", broker: "groww" }) === "/api/brokers/groww/login?next=%2Fsettings%2Fbrokers", "signInPath: Zerodha's quick connect and Groww sign in and come back to Settings → Brokers");
ok(actionsOf(rowsFor(["demo"], ["demo-zerodha"], { ...ready, demo: true })) === "zerodha:blocked/public-demo,groww:blocked/public-demo,angelone:blocked/public-demo,cas:upload", "brokerRows: on the public demo every broker's Connect explains, and the CAS still opens (read in the browser)");
const switchedOff = rowsFor(["demo", "manual"], []);
ok(actionsOf(switchedOff) === "zerodha:blocked/switched-off,groww:blocked/switched-off,angelone:upload,cas:upload" && switchedOff[0]?.connect.kind === "blocked" && switchedOff[0].connect.dataSource === "kite-mcp" && switchedOff[1]?.connect.kind === "blocked" && switchedOff[1].connect.dataSource === "groww-mcp", "brokerRows: a broker whose data source is off names the key that switches it on");
ok(actionsOf(rowsFor(["manual", "kite-mcp", "groww-mcp"], [], { ...ready, encryption: false })) === "zerodha:blocked/needs-setup,groww:blocked/needs-setup,angelone:upload,cas:upload", "brokerRows: a sign-in needs the encryption key; uploads don't");
ok(actionsOf(rowsFor(["manual", "kite-mcp", "groww-mcp"], [], { ...ready, needsMigration: true })) === "zerodha:sign-in,groww:blocked/needs-migration,angelone:blocked/needs-migration,cas:blocked/needs-migration", "brokerRows: without the brokers migration only Zerodha connects");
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

console.log(`${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
