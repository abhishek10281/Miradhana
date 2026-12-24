/**
 * The module registry: every feature of Miradhana is a module that can be
 * switched on or off. The server decides which modules exist on this install
 * (`MIRADHANA_MODULES`, see src/lib/config.ts); each person can then hide the
 * ones they don't use in Settings → Modules. Pure and shared by the server
 * (middleware, /api/me) and the browser (menu). Tested in scripts/test-modules.ts.
 */
import { HOME_PATH } from "./appPath";

/** The key of a pluggable module. */
export type ModuleKey = "overview" | "plan" | "insights" | "budget" | "tax" | "stocks" | "history" | "ask";

/** One pluggable module: where it lives, what it does and what it needs to be useful. */
export interface ModuleDefinition {
  key: ModuleKey;
  /** menu label */
  label: string;
  /** page path */
  href: string;
  /** one line for the README table and Settings → Modules */
  description: string;
  /** what the module needs beyond the app itself */
  needs: string;
  /** API prefixes that belong only to this module: they answer 404 when the module is off */
  api: string[];
}

/** Every module, in menu order. */
export const MODULES: readonly ModuleDefinition[] = [
  {
    key: "overview",
    label: "Overview",
    href: HOME_PATH,
    description: "Money put in, worth today and gain, net worth, every fund and SIP, a today card and a weekly review.",
    needs: "A data source with holdings (demo data works).",
    api: [],
  },
  {
    key: "plan",
    label: "Plan",
    href: "/plan",
    description: "What SIP do I need by a date? Can my SIP get me there? Step-ups, a chart, the road ahead and saved plans.",
    needs: "Nothing: works from your SIPs, or from numbers you type.",
    api: ["/api/finance/scenarios"],
  },
  {
    key: "insights",
    label: "Insights",
    href: "/insights",
    description: "Returns and XIRR, rebalancing, financial-independence year, missed SIPs, SIP calendar, exit load and lock-in, SWP and STP plans.",
    needs: "A data source with holdings; history grows with each snapshot.",
    api: ["/api/finance/insights", "/api/finance/returns", "/api/finance/mf-plans", "/api/finance/plan-transactions"],
  },
  {
    key: "budget",
    label: "Budget",
    href: "/budget",
    description: "Monthly budget: salary, fixed costs in groups, bank and card statement import, bills due, spending patterns.",
    needs: "A database (the built-in one works). Statements are read in your browser.",
    api: ["/api/budget", "/api/finance/spending"],
  },
  {
    key: "tax",
    label: "Tax",
    href: "/tax",
    description: "This year's income tax under both regimes: salary slips, capital gains from fund orders and the stock tradebook, advance tax dates.",
    needs: "Nothing required; fund orders and a tradebook import fill in the gains.",
    api: [],
  },
  {
    key: "stocks",
    label: "Stocks",
    href: "/stocks",
    description: "Holdings, today's movers, concentration, sectors, and from a tradebook: lots, realised gains, tax harvesting and returns.",
    needs: "Stock holdings from a data source; a tradebook CSV for lots and gains.",
    api: ["/api/stocks/insights", "/api/stocks/trades"],
  },
  {
    key: "history",
    label: "History",
    href: "/history",
    description: "SIPs by financial year with missed instalments, money in and out, SIP changes over time, redemptions and switches.",
    needs: "Snapshots (saved automatically) and fund orders or a tradebook import.",
    api: ["/api/finance/sip-history"],
  },
  {
    key: "ask",
    label: "Ask",
    href: "/ask",
    description: "Ask about your own money and get the answer from your own data, with the figures behind it.",
    needs: "Nothing for the suggested questions; a model run with Ollama to type your own.",
    api: ["/api/ask"],
  },
];

const MODULE_KEYS = new Set<string>(MODULES.map((definition) => definition.key));

/** True for a known module key. */
const isModuleKey = (value: string): value is ModuleKey => MODULE_KEYS.has(value);

/**
 * The modules a comma-separated list switches on, in menu order. Empty, unset
 * or `all` means every module; unknown names are ignored (and reported by the
 * setup check). A list with no known name falls back to every module, so a typo
 * never leaves an empty app.
 */
export function parseModuleList(value: string | undefined | null): ModuleKey[] {
  const wanted = (value ?? "")
    .split(",")
    .map((part) => part.trim().toLowerCase())
    .filter(Boolean);
  if (!wanted.length || wanted.includes("all")) return MODULES.map((definition) => definition.key);
  const known = MODULES.filter((definition) => wanted.includes(definition.key)).map((definition) => definition.key);
  return known.length ? known : MODULES.map((definition) => definition.key);
}

/** Names in a module list that aren't modules, for the setup check. */
export function unknownModules(value: string | undefined | null): string[] {
  return (value ?? "")
    .split(",")
    .map((part) => part.trim().toLowerCase())
    .filter((part) => part && part !== "all" && !isModuleKey(part));
}

const under = (path: string, prefix: string) => path === prefix || path.startsWith(`${prefix}/`);

/** The module a page or API path belongs to, or null for shared routes (settings, portfolio, sign-in, ...). */
export function moduleForPath(path: string): ModuleKey | null {
  for (const definition of MODULES) if (under(path, definition.href) || definition.api.some((apiPrefix) => under(path, apiPrefix))) return definition.key;
  return null;
}

/** The modules to draw in the menu: on for this install and not hidden by the person. */
export function menuModules(enabled: readonly ModuleKey[], hidden: readonly string[] = []): ModuleDefinition[] {
  const visible = MODULES.filter((definition) => enabled.includes(definition.key) && !hidden.includes(definition.key));
  // Hiding everything would leave nothing to open: then the person's choice is ignored.
  return visible.length ? visible : MODULES.filter((definition) => enabled.includes(definition.key));
}

/** The page the app starts on: Overview, or the first module that is on when Overview is switched off. */
export function homeHref(enabled: readonly ModuleKey[]): string {
  return MODULES.find((definition) => enabled.includes(definition.key))?.href ?? HOME_PATH;
}
