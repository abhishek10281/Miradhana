import "server-only";
import { HOME_PATH } from "@/lib/appPath";
import { addMonths, isMonth, summariseMonth } from "@/lib/budget";
import { loadBudget } from "@/lib/budgetDb";
import { enabledModules } from "@/lib/config";
import { db } from "@/lib/db";
import { financeInsights, financeNetWorth, loadPortfolio, stocksInsights } from "@/lib/financeDb";
import { fmtMonth } from "@/lib/format";
import type { ModuleKey } from "@/lib/modules";
import type { Figure, FigureUnit } from "@/lib/askAnswers";
import type { AskTool } from "@/lib/askLoop";
import type { TrackedReturn } from "@/lib/insights";

/**
 * The read-only tools behind Ask Miradhana. Each runs for the signed-in
 * person, calls the same functions the pages use, and copies named fields into
 * figures, so folios, e-mail addresses, payees and statement lines never
 * reach an answer or a model.
 */

/** Most holdings listed one by one in a result. */
const LISTED = 12;

/** Today in India as YYYY-MM-DD, whatever time zone the server runs in. */
export const indiaToday = (now = new Date()) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(now);

/** Builds figures that share a date and a page. */
const figureMaker = (asOf: string | null, href: string) => (id: string, label: string, value: number | string, unit: FigureUnit = "rupees"): Figure => ({ id, label, value, unit, asOf, href });

/** A gold ETF held as a stock (GOLDBEES and the like). */
const isGoldEtf = (stock: { kind: string }) => /gold/i.test(stock.kind);

const NO_HOLDINGS = "There are no holdings yet. Add them in Settings, under Brokers or Your holdings.";
const noArguments = { type: "object" as const, properties: {} };

const portfolioTool = (userId: string): AskTool => ({
  name: "get_portfolio",
  description: "What the person holds: money put in, value today and gain, in total and for each fund and stock. Use it for the portfolio, investments, or one fund.",
  parameters: { type: "object", properties: { category: { type: "string", enum: ["all", "Equity", "Debt", "Gold", "Stocks"], description: "Only this kind of holding. Gold covers gold funds and gold ETFs. Default all." } } },
  check: (input) => {
    const category = String(input.category ?? "all");
    return ["all", "Equity", "Debt", "Gold", "Stocks"].includes(category) ? { category } : "category must be all, Equity, Debt, Gold or Stocks.";
  },
  status: () => "Reading your holdings",
  run: async ({ category }) => {
    const portfolio = await loadPortfolio(userId);
    const funds = category === "Stocks" ? [] : portfolio.funds.filter((fund) => category === "all" || fund.category === category);
    const stocks = category === "all" || category === "Stocks" ? portfolio.stocks : category === "Gold" ? portfolio.stocks.filter(isGoldEtf) : [];
    const holdings = [...funds.map((fund) => ({ name: fund.name, invested: fund.invested, current: fund.current })), ...stocks.map((stock) => ({ name: stock.symbol, invested: stock.invested, current: stock.current }))].sort((left, right) => right.current - left.current);
    if (!holdings.length) return { figures: [], note: portfolio.asOf ? "There are no holdings of that kind." : NO_HOLDINGS };
    const figure = figureMaker(portfolio.asOf, HOME_PATH);
    const invested = holdings.reduce((total, holding) => total + holding.invested, 0);
    const current = holdings.reduce((total, holding) => total + holding.current, 0);
    const prefix = category === "all" ? "portfolio" : category.toLowerCase();
    const title = category === "all" ? "Portfolio" : category;
    return {
      figures: [
        figure(`${prefix}_current`, `${title}: worth today`, current),
        figure(`${prefix}_invested`, `${title}: money put in`, invested),
        figure(`${prefix}_gain`, `${title}: gain`, current - invested),
        ...(invested > 0 ? [figure(`${prefix}_gain_percent`, `${title}: gain on money put in`, ((current - invested) / invested) * 100, "percent")] : []),
        ...holdings.slice(0, LISTED).flatMap((holding, index) => [
          // The kind is part of each id, so gold and debt in one answer don't overwrite each other.
          figure(`${prefix}_holding_${index + 1}_name`, `${title}: holding ${index + 1} by value`, holding.name, "name"),
          figure(`${prefix}_holding_${index + 1}_current`, `${holding.name}: worth today`, holding.current),
          figure(`${prefix}_holding_${index + 1}_gain`, `${holding.name}: gain`, holding.current - holding.invested),
        ]),
      ],
    };
  },
});

const netWorthTool = (userId: string): AskTool => ({
  name: "get_net_worth",
  description: "Net worth: the portfolio plus other things owned (EPF, PPF, bank, gold, property) minus loans, each listed.",
  parameters: noArguments,
  check: () => ({}),
  status: () => "Adding up what you own and owe",
  run: async () => {
    const worth = await financeNetWorth(userId);
    if (!worth.asOf && !worth.assets.length) return { figures: [], note: NO_HOLDINGS };
    const figure = figureMaker(worth.asOf, HOME_PATH);
    return {
      figures: [
        figure("net_worth", "Net worth", worth.total),
        figure("net_worth_portfolio", "Portfolio", worth.portfolio),
        figure("net_worth_owned", "Other things owned", worth.owned),
        figure("net_worth_owed", "Owed on loans", worth.owed),
        ...worth.assets.slice(0, LISTED).map((asset, index) => ({ ...figure(`asset_${index + 1}`, `${asset.kind}: ${asset.label || asset.kind}`, asset.value), asOf: asset.updated || worth.asOf })),
      ],
    };
  },
});

/** Best and weakest of one kind of holding, by yearly return and by rupees gained, then each holding. Funds and stocks are never ranked together. */
function rankedReturns(kind: "fund" | "stock", holdings: readonly TrackedReturn[], figure: ReturnType<typeof figureMaker>): Figure[] {
  if (!holdings.length) return [];
  const byGain = [...holdings].sort((left, right) => right.gain - left.gain);
  const byReturn = holdings.filter((holding) => holding.xirr != null).sort((left, right) => right.xirr! - left.xirr!);
  const pick = (id: string, words: string, holding: TrackedReturn | undefined) =>
    holding ? [figure(`${id}_name`, `${words}: name`, holding.name, "name"), figure(`${id}_gain`, `${words}: gain in rupees`, holding.gain), ...(holding.xirr == null ? [] : [figure(`${id}_xirr`, `${words}: yearly return`, holding.xirr * 100, "percent")])] : [];
  return [
    ...pick(`best_${kind}_by_return`, `Best performing ${kind}, by yearly return`, byReturn[0]),
    ...pick(`weakest_${kind}_by_return`, `Weakest ${kind}, by yearly return`, byReturn.at(-1)),
    ...pick(`best_${kind}_by_gain`, `${kind === "fund" ? "Fund" : "Stock"} with the largest gain in rupees`, byGain[0]),
    ...byGain.slice(0, LISTED).flatMap((holding, index) => [
      figure(`returns_${kind}_${index + 1}_gain`, `${holding.name} (${kind}): gain since tracking began`, holding.gain),
      ...(holding.xirr == null ? [] : [figure(`returns_${kind}_${index + 1}_xirr`, `${holding.name} (${kind}): yearly return`, holding.xirr * 100, "percent")]),
    ]),
  ];
}

const returnsTool = (userId: string): AskTool => ({
  name: "get_returns",
  description: "Returns since Miradhana began tracking: gain in rupees and yearly return (XIRR), overall, the best and weakest fund and stock, and each holding. Best or weakest means by yearly return unless the person asks about rupees.",
  parameters: noArguments,
  check: () => ({}),
  status: () => "Working out your returns",
  run: async () => {
    const { returns, asOf } = await financeInsights(userId);
    if (!returns.portfolio) return { figures: [], note: NO_HOLDINGS };
    const figure = figureMaker(asOf, "/insights");
    return {
      note: returns.portfolio.xirr == null ? "The yearly return (XIRR) needs a longer history first." : undefined,
      figures: [
        figure("returns_since", "Tracked since", returns.portfolio.since, "date"),
        figure("returns_gain", "Gain since tracking began", returns.portfolio.gain),
        ...(returns.portfolio.xirr == null ? [] : [figure("returns_xirr", "Yearly return (XIRR)", returns.portfolio.xirr * 100, "percent")]),
        ...rankedReturns("fund", returns.holdings.filter((holding) => holding.kind === "mf"), figure),
        ...rankedReturns("stock", returns.holdings.filter((holding) => holding.kind === "stock"), figure),
      ],
    };
  },
});

/** Goals are worked out on the Plan page until Ask shares its inputs (slice 1b of the design). */
const planTool = (): AskTool => ({
  name: "open_plan",
  description: "For goals: the SIP needed to reach an amount by a date, or when an amount will be reached.",
  parameters: noArguments,
  check: () => ({}),
  status: () => "Checking what Plan can do",
  run: async () => ({ figures: [], note: "Ask can't work out goals yet. The Plan page can: enter the target and the date there and it shows the SIP you need.", final: true }),
});

const sipsTool = (userId: string, insightsOn: boolean): AskTool => ({
  name: "get_sips",
  description: "The monthly SIPs that are running: the amount for each fund, the total, and SIPs whose instalment seems missed.",
  parameters: noArguments,
  check: () => ({}),
  status: () => "Reading your SIPs",
  run: async () => {
    const portfolio = await loadPortfolio(userId);
    const running = portfolio.funds.filter((fund) => fund.sip > 0).sort((left, right) => right.sip - left.sip);
    if (!running.length) return { figures: [], note: portfolio.asOf ? "No SIPs are running." : NO_HOLDINGS };
    const figure = figureMaker(portfolio.asOf, "/plan");
    const checks = insightsOn ? (await financeInsights(userId)).sipChecks : null;
    return {
      figures: [
        figure("sip_total", "All SIPs, a month", portfolio.monthlySip),
        figure("sip_count", "SIPs running", running.length, "count"),
        ...(checks?.ready ? [figure("sip_missed_count", "SIPs with no recent instalment", checks.missing.length, "count")] : []),
        ...running.slice(0, LISTED).flatMap((fund, index) => [figure(`sip_${index + 1}_name`, `SIP ${index + 1} by amount: fund`, fund.name, "name"), figure(`sip_${index + 1}_amount`, `${fund.name}: SIP a month`, fund.sip)]),
      ],
    };
  },
});

const budgetTool = (userId: string, today: string): AskTool => ({
  name: "get_budget_month",
  description: "One month's budget: salary, spent, saved, left, and spending by category (Food, Groceries, Rent, Travel and so on). Call it once for each month asked about.",
  parameters: { type: "object", properties: { month: { type: "string", description: `The month as YYYY-MM, or "last" for last month. This month is ${today.slice(0, 7)}, last month is ${addMonths(today.slice(0, 7), -1)}.` } } },
  check: (input) => {
    const thisMonth = today.slice(0, 7);
    const month = input.month === "last" ? addMonths(thisMonth, -1) : (input.month ?? thisMonth);
    if (!isMonth(month)) return "month must look like 2026-11.";
    return month > thisMonth ? "That month hasn't started yet." : { month };
  },
  status: ({ month }) => `Reading the budget for ${fmtMonth(month)}`,
  run: async ({ month }) => {
    const { data, dataMonths } = await loadBudget(userId, month, { createDefaults: false });
    const summary = summariseMonth(data, month, new Date(`${today}T12:00:00`));
    if (!dataMonths.includes(month) && !summary.spent) return { figures: [], note: `There is no spending recorded for ${fmtMonth(month)}.` };
    const name = fmtMonth(month);
    // The month is part of each id, so two months in one answer don't overwrite each other.
    const suffix = month === today.slice(0, 7) ? "" : month === addMonths(today.slice(0, 7), -1) ? "_last_month" : `_${month.replace("-", "_")}`;
    const categories = summary.byCategory.filter((row) => row.amount > 0);
    const figure = figureMaker(month === today.slice(0, 7) ? today : null, "/budget");
    return {
      figures: [
        figure(`budget_month${suffix}`, "Month", month, "month"),
        figure(`budget_spent${suffix}`, `Spent in ${name}`, summary.spent),
        ...(summary.salary ? [figure(`budget_salary${suffix}`, `Salary for ${name}`, summary.salary.amount)] : []),
        ...(summary.left == null ? [] : [figure(`budget_left${suffix}`, `Left in ${name}`, summary.left)]),
        figure(`budget_saved${suffix}`, `Saved or invested in ${name}`, summary.saved),
        ...categories.slice(0, 2).flatMap((row, index) => [
          figure(`budget_top_${index + 1}_name${suffix}`, `Largest spending ${index + 1} in ${name}: category`, row.category, "name"),
          figure(`budget_top_${index + 1}_amount${suffix}`, `${row.category} in ${name}`, row.amount),
        ]),
        ...categories.map((row) => figure(`budget_${row.category.toLowerCase().replace(/\W+/g, "_")}${suffix}`, `${row.category} in ${name}`, row.amount)),
      ],
    };
  },
});

const stocksTool = (userId: string): AskTool => ({
  name: "get_stocks",
  description: "The person's stocks: value, gain, each stock's share, and how concentrated they are.",
  parameters: noArguments,
  check: () => ({}),
  status: () => "Reading your stocks",
  run: async () => {
    const stocks = await stocksInsights(userId);
    if (!stocks.concentration.rows.length) return { figures: [], note: "There are no stocks in your portfolio." };
    const figure = figureMaker(stocks.asOf, "/stocks");
    return {
      figures: [
        figure("stocks_current", "Stocks: worth today", stocks.current),
        figure("stocks_invested", "Stocks: money put in", stocks.invested),
        figure("stocks_gain", "Stocks: gain", stocks.current - stocks.invested),
        figure("stocks_top_count", "Largest stocks counted together", Math.min(3, stocks.concentration.rows.length), "count"),
        figure("stocks_top3_share", "Largest stocks together, share of stocks", stocks.concentration.top3, "percent"),
        figure("stocks_share_of_everything", "Stocks, share of the whole portfolio", stocks.concentration.ofEverything, "percent"),
        ...stocks.concentration.rows.slice(0, LISTED).flatMap((row, index) => [
          figure(`stock_${index + 1}_name`, `Stock ${index + 1} by value: name`, row.symbol, "name"),
          figure(`stock_${index + 1}_value`, `${row.symbol}: worth today`, row.value),
          figure(`stock_${index + 1}_share`, `${row.symbol}: share of stocks`, row.share, "percent"),
        ]),
      ],
    };
  },
});

/** The modules this person can use: on for the install and not hidden by them. */
export async function modulesFor(userId: string): Promise<ModuleKey[]> {
  const { data } = await db()!.from("app_state").select("value").eq("user_id", userId).eq("key", "hiddenModules").maybeSingle();
  const hidden: unknown[] = Array.isArray(data?.value) ? data.value : [];
  return enabledModules().filter((key) => !hidden.includes(key));
}

/** The tools for one person, leaving out those whose module is off or hidden. */
export function askTools(userId: string, modules: readonly ModuleKey[], today: string): AskTool[] {
  return [
    portfolioTool(userId),
    netWorthTool(userId),
    sipsTool(userId, modules.includes("insights")),
    ...(modules.includes("insights") ? [returnsTool(userId)] : []),
    ...(modules.includes("budget") ? [budgetTool(userId, today)] : []),
    ...(modules.includes("stocks") ? [stocksTool(userId)] : []),
    ...(modules.includes("plan") ? [planTool()] : []),
  ];
}
