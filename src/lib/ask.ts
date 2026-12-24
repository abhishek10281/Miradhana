/**
 * What the ask box on top of every page can find: common questions with the
 * page that answers them, the pages themselves, and the person's own funds and
 * stocks. It only jumps to what Miradhana already shows; it doesn't answer
 * free-form questions, and what is typed never leaves the browser. Pure;
 * tested in scripts/test-ask.ts.
 */
import type { ModuleDefinition, ModuleKey } from "./modules";

/** One thing the ask box can jump to. */
export interface AskTarget {
  key: string;
  label: string;
  /** what kind of thing it is, shown on the right */
  hint: string;
  href: string;
  /** more words it can be found by */
  keywords: string;
}

/** Questions people ask often, each with the part of the app that answers it. `module` null: always there. */
const QUESTIONS: readonly { module: ModuleKey | null; label: string; href: string; keywords: string }[] = [
  { module: "plan", label: "What SIP do I need?", href: "/plan", keywords: "goal target monthly crore reach plan" },
  { module: "stocks", label: "How are my stocks doing today?", href: "/stocks#today-h", keywords: "movers up down change price" },
  { module: "insights", label: "Did I miss a SIP?", href: "/insights?tab=sips#sipc-h", keywords: "missed skipped instalment check" },
  { module: "tax", label: "How much tax do I owe?", href: "/tax", keywords: "income regime advance refund" },
  { module: "budget", label: "What's left to spend this month?", href: "/budget", keywords: "salary bills spending money" },
  { module: "insights", label: "What are my returns?", href: "/insights#ret-h", keywords: "xirr profit gain performance" },
  { module: "insights", label: "Should I rebalance?", href: "/insights#reb-h", keywords: "equity debt gold allocation target" },
  { module: "insights", label: "When can I stop working?", href: "/insights#fire-h", keywords: "fire retire financial independence" },
  { module: "insights", label: "What happens if I sell a fund?", href: "/insights?tab=sell#sell-h", keywords: "exit load lock-in elss redeem tax" },
  { module: null, label: "Connect a broker", href: "/settings/brokers", keywords: "zerodha kite groww angel one cas import settings" },
  { module: null, label: "Settings", href: "/settings", keywords: "modules data sources alerts" },
  { module: null, label: "Connect a database", href: "/settings/database", keywords: "connection string postgres supabase storage encryption key secrets settings" },
  { module: null, label: "Download or delete my data", href: "/settings/account", keywords: "account export people invite activity" },
];

/** A holding as the ask box needs it. */
interface NamedHolding {
  id: string;
  name: string;
}

/** Everything the ask box can jump to, questions first, for the modules in the person's menu and the holdings they have. */
export function askTargets(modules: readonly ModuleDefinition[], funds: readonly NamedHolding[], stocks: readonly NamedHolding[]): AskTarget[] {
  const shown = new Set(modules.map((definition) => definition.key));
  const questions = QUESTIONS.filter((question) => question.module === null || shown.has(question.module)).map((question) => ({
    key: `question:${question.href}:${question.label}`,
    label: question.label,
    hint: modules.find((definition) => definition.key === question.module)?.label ?? "Settings",
    href: question.href,
    keywords: question.keywords,
  }));
  const pages = modules.map((definition) => ({ key: `page:${definition.key}`, label: definition.label, hint: "Page", href: definition.href, keywords: definition.description }));
  const fundTargets = shown.has("overview") ? funds.map((fund) => ({ key: `fund:${fund.id}`, label: fund.name, hint: "Fund", href: "/overview?tab=holdings#funds-h", keywords: "mutual fund" })) : [];
  const stockTargets = shown.has("stocks") ? stocks.map((stock) => ({ key: `stock:${stock.id}`, label: stock.name, hint: "Stock", href: "/stocks#stock-holdings", keywords: "stock share" })) : [];
  return [...questions, ...pages, ...fundTargets, ...stockTargets];
}

/** How well a target fits the typed words: 0 the name starts with them, 1 the name has them all, 2 its other words do, null no fit. */
function fit(target: AskTarget, typed: string, words: string[]): number | null {
  const label = target.label.toLowerCase();
  if (label.startsWith(typed)) return 0;
  if (words.every((word) => label.includes(word))) return 1;
  const everything = `${label} ${target.keywords.toLowerCase()}`;
  return words.every((word) => everything.includes(word)) ? 2 : null;
}

/** The targets that fit what was typed, best first; with nothing typed, the first `limit` (the questions). */
export function findTargets(targets: readonly AskTarget[], query: string, limit = 7): AskTarget[] {
  const typed = query.trim().toLowerCase();
  if (!typed) return targets.slice(0, limit);
  const words = typed.split(/\s+/);
  return targets
    .map((target) => ({ target, rank: fit(target, typed, words) }))
    .filter((match): match is { target: AskTarget; rank: number } => match.rank !== null)
    .sort((left, right) => left.rank - right.rank)
    .slice(0, limit)
    .map((match) => match.target);
}
