/* Unit tests for the plug-in registries: src/lib/modules.ts and src/lib/dataSources.ts. */
import { MODULES, homeHref, menuModules, moduleForPath, parseModuleList, unknownModules } from "../src/lib/modules";
import { DEFAULT_DATA_SOURCES, dataSourceForPath, parseDataSources, unknownDataSources } from "../src/lib/dataSources";

let pass = 0;
let fail = 0;
const ok = (condition: boolean, message: string) => {
  if (condition) pass++;
  else fail++;
  console.log(condition ? "✓" : "✗", message);
};

// --- modules
const every = MODULES.map((definition) => definition.key).join();
ok(parseModuleList(undefined).join() === every && parseModuleList("").join() === every && parseModuleList("all").join() === every, "parseModuleList: unset, empty or all means every module");
ok(parseModuleList(" Tax, plan ").join() === "plan,tax", "parseModuleList: trims, ignores case, keeps menu order");
ok(parseModuleList("plan,goals").join() === "plan", "parseModuleList: unknown names are ignored");
ok(parseModuleList("goals,health").join() === every, "parseModuleList: no known name falls back to every module");
ok(unknownModules("plan, goals,all,Health").join() === "goals,health", "unknownModules: lists names that aren't modules");
ok(moduleForPath("/overview") === "overview" && moduleForPath("/") === null && moduleForPath("/plan") === "plan" && moduleForPath("/stocks/x") === "stocks", "moduleForPath: pages");
ok(moduleForPath("/api/budget/items") === "budget" && moduleForPath("/api/finance/spending") === "budget" && moduleForPath("/api/stocks/trades/import") === "stocks", "moduleForPath: API routes that belong to one module");
ok(moduleForPath("/settings") === null && moduleForPath("/api/portfolio") === null && moduleForPath("/api/stocks/tax") === null && moduleForPath("/api/finance/history") === null && moduleForPath("/planner") === null, "moduleForPath: shared routes belong to no module");
ok(menuModules(["overview", "plan", "tax"], ["plan"]).map((definition) => definition.key).join() === "overview,tax", "menuModules: on for the install, minus hidden ones");
ok(menuModules(["plan"], ["plan"]).map((definition) => definition.key).join() === "plan", "menuModules: hiding everything is ignored");
ok(homeHref(["plan", "tax"]) === "/plan" && homeHref(["overview", "plan"]) === "/overview", "homeHref: the first module that is on");

// --- data sources
ok(parseDataSources(undefined).join() === DEFAULT_DATA_SOURCES.join() && DEFAULT_DATA_SOURCES.join() === "demo,manual,kite-mcp,indmoney-mcp,upstox-mcp,fyers-mcp,dhan-mcp", "parseDataSources: by default demo, manual and the brokers that sign in on their own page; your own Kite app stays opt-in");
ok(parseDataSources("KITE-MCP, manual").join() === "manual,kite-mcp", "parseDataSources: a list, in Settings order");
ok(parseDataSources("all").length === 8 && parseDataSources("none").length === 0 && parseDataSources("bank").length === 0, "parseDataSources: all, none, and unknown names");
ok(unknownDataSources("kite,bank,none,groww-mcp").join() === "bank" && parseDataSources("manual,groww-mcp").join() === "manual", "unknownDataSources: a retired source (groww-mcp) is ignored without a warning");
ok(dataSourceForPath("/api/kite/login") === "kite" && dataSourceForPath("/api/kite-mcp/callback") === "kite-mcp" && dataSourceForPath("/api/portfolio/import") === "manual" && dataSourceForPath("/api/portfolio") === null, "dataSourceForPath");
ok(dataSourceForPath("/api/brokers/indmoney/login") === "indmoney-mcp" && ["upstox", "fyers", "dhan"].every((broker) => dataSourceForPath(`/api/brokers/${broker}/callback`) === `${broker}-mcp`) && dataSourceForPath("/api/brokers/upload") === "manual" && dataSourceForPath("/api/brokers") === null && dataSourceForPath("/api/brokers/sync") === null, "dataSourceForPath: each broker's sign-in belongs to its own source, uploads to manual, the broker list to none");

console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
