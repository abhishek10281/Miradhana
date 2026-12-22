import "server-only";
import { db } from "@/lib/db";
import {
  addMonths,
  defaultItems,
  isBudgetCategory,
  isMonth,
  missingFromDatabase,
  withAmountFrom,
  withSalaryFrom,
  type BudgetCategory,
  type BudgetData,
  type BudgetExtra,
  type BudgetItem,
  type BudgetMonth,
  type BudgetTransaction,
  type CategoryRule,
  type SalarySetting,
  type StarterPlan,
} from "@/lib/budget";

/**
 * Server-side reads and writes for the budget tracker (tables from migrations
 * 0004_budget.sql and 0008_budget_setup.sql). Every query is filtered by the
 * signed-in user's id. Until 0008 is applied, the fixed salary is empty and
 * groups are only items that have sub-items, as before.
 */

/** Months of history loaded with a month, for comparisons and patterns. */
const HISTORY_MONTHS = 6;

interface ItemRow {
  id: string;
  name: string;
  parent_id: string | null;
  category: string;
  due_day: number | null;
  payee: string | null;
  starts_month: string;
  stops_month: string | null;
  position: number;
  /** missing before migration 0008 */
  is_group?: boolean | null;
}
interface AmountRow {
  item_id: string;
  from_month: string;
  amount: number;
}
interface TransactionRow {
  txn_key: string;
  account: "bank" | "card";
  occurred_on: string;
  description: string;
  merchant: string;
  amount: number;
  direction: "out" | "in";
  category: string;
  item_id: string | null;
  balance: number | null;
  sequence: number;
}

const client = () => {
  const connection = db();
  if (!connection) throw new Error("database not configured");
  return connection;
};

/** Throws the database error, with a hint when the budget tables don't exist yet. */
function check(error: { message: string } | null) {
  if (!error) return;
  throw new Error(/budget_/.test(error.message) && /exist|relation|not found/i.test(error.message) ? "Run migration 0004_budget.sql first." : error.message);
}

const lastDay = (month: string) => {
  const [year, monthNumber] = month.split("-").map(Number);
  return `${month}-${String(new Date(year, monthNumber, 0).getDate()).padStart(2, "0")}`;
};

const toCategory = (value: string): BudgetCategory => (isBudgetCategory(value) ? value : "Other");

const toTransaction = (row: TransactionRow): BudgetTransaction => ({
  key: row.txn_key,
  account: row.account,
  date: String(row.occurred_on).slice(0, 10),
  description: row.description,
  merchant: row.merchant,
  amount: Number(row.amount),
  direction: row.direction,
  category: toCategory(row.category),
  itemId: row.item_id,
  balance: row.balance == null ? null : Number(row.balance),
  sequence: row.sequence ?? 0,
});

/** A budget item as a database row (is_group included; see insertItems for databases without it). */
const itemRow = (userId: string, item: Omit<BudgetItem, "amounts">) => ({
  user_id: userId,
  id: item.id,
  name: item.name,
  parent_id: item.parentId,
  category: item.category,
  due_day: item.dueDay,
  payee: item.payee,
  starts_month: item.startsMonth,
  stops_month: item.stopsMonth,
  position: item.position,
  is_group: item.isGroup,
});

/** Inserts item rows; before migration 0008 (no is_group column) inserts them again without it. */
async function insertItems(rows: ReturnType<typeof itemRow>[]) {
  const connection = client();
  const { error } = await connection.from("budget_items").insert(rows);
  if (error && missingFromDatabase(error.message, "is_group")) {
    check((await connection.from("budget_items").insert(rows.map(({ is_group: _isGroup, ...rest }) => rest))).error);
    return;
  }
  check(error);
}

/** Recurring items with their amount history; creates the default items the first time, unless `createDefaults` is false (reads that must not write). */
export async function loadItems(userId: string, month: string, { createDefaults = true } = {}): Promise<BudgetItem[]> {
  const connection = client();
  // select * so this works with and without the is_group column (migration 0008)
  const { data: itemRows, error } = await connection.from("budget_items").select("*").eq("user_id", userId).order("position");
  check(error);
  if (!itemRows?.length) {
    if (!createDefaults) return [];
    const defaults = defaultItems(month);
    await insertItems(defaults.map((item) => itemRow(userId, item)));
    return defaults;
  }
  const { data: amountRows, error: amountError } = await connection.from("budget_item_amounts").select("item_id, from_month, amount").eq("user_id", userId);
  check(amountError);
  return (itemRows as ItemRow[]).map((row) => ({
    id: row.id,
    name: row.name,
    parentId: row.parent_id,
    isGroup: Boolean(row.is_group),
    category: toCategory(row.category),
    dueDay: row.due_day,
    payee: row.payee,
    startsMonth: row.starts_month,
    stopsMonth: row.stops_month,
    position: row.position,
    amounts: ((amountRows ?? []) as AmountRow[]).filter((amountRow) => amountRow.item_id === row.id).map((amountRow) => ({ fromMonth: amountRow.from_month, amount: Number(amountRow.amount) })),
  }));
}

/**
 * The fixed salary and its changes. `ready` is false while migration 0008
 * hasn't been applied (no budget_salary table): the budget then works as
 * before, with the salary entered month by month.
 */
async function loadSalaries(userId: string): Promise<{ ready: boolean; salaries: SalarySetting[] }> {
  const { data, error } = await client().from("budget_salary").select("from_month, amount, credit_day").eq("user_id", userId).order("from_month");
  if (error && missingFromDatabase(error.message, "budget_salary")) return { ready: false, salaries: [] };
  check(error);
  return {
    ready: true,
    salaries: ((data ?? []) as { from_month: string; amount: number; credit_day: number | null }[]).map((row) => ({ fromMonth: row.from_month, amount: Number(row.amount), creditDay: row.credit_day })),
  };
}

/** Error thrown when the fixed salary is saved before migration 0008 is applied. */
const SALARY_NEEDS_MIGRATION = "Run migration 0008_budget_setup.sql to keep one salary for every month. Until then, enter it for this month only.";

/** Sets the salary from a month onward (earlier months keep theirs; later changes stay). */
export async function saveSalary(userId: string, setting: SalarySetting) {
  const { ready, salaries } = await loadSalaries(userId);
  if (!ready) throw new Error(SALARY_NEEDS_MIGRATION);
  const kept = withSalaryFrom(salaries, setting).find((existing) => existing.fromMonth === setting.fromMonth)!;
  const { error } = await client()
    .from("budget_salary")
    .upsert({ user_id: userId, from_month: kept.fromMonth, amount: kept.amount, credit_day: kept.creditDay, updated_at: new Date().toISOString() }, { onConflict: "user_id,from_month" });
  check(error);
}

/** Removes the salary change made in one month (the one before it applies again). */
export async function deleteSalary(userId: string, fromMonth: string) {
  const { error } = await client().from("budget_salary").delete().eq("user_id", userId).eq("from_month", fromMonth);
  if (error && missingFromDatabase(error.message, "budget_salary")) throw new Error(SALARY_NEEDS_MIGRATION);
  check(error);
}

/** Category rules the person saved. */
export async function loadRules(userId: string): Promise<CategoryRule[]> {
  const { data, error } = await client().from("budget_rules").select("pattern, category").eq("user_id", userId).order("pattern");
  check(error);
  return ((data ?? []) as { pattern: string; category: string }[]).map((row) => ({ pattern: row.pattern, category: toCategory(row.category) }));
}

/**
 * Everything needed to show a month: items, the fixed salary, the month's
 * extras, month settings and transactions for the month and the six before
 * it, rules, and every month that has data (for the month picker).
 * `setupReady` says whether migration 0008 is applied. With `createDefaults`
 * false it only reads.
 */
export async function loadBudget(userId: string, month: string, options: { createDefaults?: boolean } = {}): Promise<{ data: BudgetData; dataMonths: string[]; setupReady: boolean }> {
  const connection = client();
  const from = addMonths(month, -HISTORY_MONTHS);
  const [items, rules, salaryState, extras, months, transactions, allDates, allMonthRows] = await Promise.all([
    loadItems(userId, month, options),
    loadRules(userId),
    loadSalaries(userId),
    connection.from("budget_extras").select("id, month, name, category, amount").eq("user_id", userId).gte("month", from).lte("month", month),
    connection.from("budget_months").select("month, salary, opening_balance, paid_by_hand").eq("user_id", userId).gte("month", from).lte("month", month),
    connection
      .from("budget_transactions")
      .select("txn_key, account, occurred_on, description, merchant, amount, direction, category, item_id, balance, sequence")
      .eq("user_id", userId)
      .gte("occurred_on", `${from}-01`)
      .lte("occurred_on", lastDay(month))
      .order("occurred_on", { ascending: false })
      .limit(20000),
    connection.from("budget_transactions").select("occurred_on").eq("user_id", userId).limit(50000),
    connection.from("budget_months").select("month").eq("user_id", userId),
  ]);
  for (const result of [extras, months, transactions, allDates, allMonthRows]) check(result.error);
  const dataMonths = new Set<string>([...((allDates.data ?? []) as { occurred_on: string }[]).map((row) => String(row.occurred_on).slice(0, 7)), ...((allMonthRows.data ?? []) as { month: string }[]).map((row) => row.month)]);
  return {
    dataMonths: [...dataMonths].filter(isMonth),
    setupReady: salaryState.ready,
    data: {
      items,
      rules,
      salaries: salaryState.salaries,
      extras: ((extras.data ?? []) as { id: string; month: string; name: string; category: string; amount: number }[]).map((row) => ({ ...row, amount: Number(row.amount), category: toCategory(row.category) })),
      months: ((months.data ?? []) as { month: string; salary: number | null; opening_balance: number | null; paid_by_hand: unknown }[]).map((row) => ({
        month: row.month,
        salary: row.salary == null ? null : Number(row.salary),
        openingBalance: row.opening_balance == null ? null : Number(row.opening_balance),
        paidByHand: Array.isArray(row.paid_by_hand) ? row.paid_by_hand.filter((id): id is string => typeof id === "string") : [],
      })),
      transactions: ((transactions.data ?? []) as TransactionRow[]).map(toTransaction),
    },
  };
}

/** Adds a recurring item or a group, with its first amount from `startsMonth` (groups have none). */
export async function addItem(userId: string, item: Omit<BudgetItem, "amounts" | "position">, amount: number) {
  const connection = client();
  const { data: last } = await connection.from("budget_items").select("position").eq("user_id", userId).order("position", { ascending: false }).limit(1);
  const position = ((last ?? []) as { position: number }[])[0]?.position ?? 0;
  await insertItems([itemRow(userId, { ...item, position: position + 1 })]);
  if (amount > 0 && !item.isGroup) await setItemAmount(userId, item.id, item.startsMonth, amount, []);
}

/** Changes an item's name, category, due day, payee words, group or stop month. */
export async function updateItem(userId: string, id: string, patch: Partial<{ name: string; category: BudgetCategory; due_day: number | null; payee: string | null; stops_month: string | null; parent_id: string | null }>) {
  if (!Object.keys(patch).length) return;
  const { error } = await client().from("budget_items").update(patch).eq("user_id", userId).eq("id", id);
  check(error);
}

/**
 * Adds the starter items someone doesn't have yet, moves their own items
 * under starter groups and marks existing groups (see starterPlan). Returns
 * how many items were added.
 */
export async function applyStarterPlan(userId: string, plan: StarterPlan): Promise<number> {
  const connection = client();
  if (plan.add.length) await insertItems(plan.add.map((item) => itemRow(userId, item)));
  for (const move of plan.move) await updateItem(userId, move.id, { parent_id: move.parentId });
  for (const groupId of plan.markGroups) {
    const { error } = await connection.from("budget_items").update({ is_group: true }).eq("user_id", userId).eq("id", groupId);
    // Before migration 0008 a group is simply an item with sub-items; nothing to mark.
    if (error && !missingFromDatabase(error.message, "is_group")) check(error);
  }
  return plan.add.length;
}

/** Sets an item's amount from a month onward (later changes are replaced). */
export async function setItemAmount(userId: string, itemId: string, fromMonth: string, amount: number, existing: { fromMonth: string; amount: number }[]) {
  const connection = client();
  const kept = withAmountFrom(existing, fromMonth, amount);
  const dropped = existing.filter((change) => !kept.some((keep) => keep.fromMonth === change.fromMonth));
  for (const change of dropped) {
    const { error } = await connection.from("budget_item_amounts").delete().eq("user_id", userId).eq("item_id", itemId).eq("from_month", change.fromMonth);
    check(error);
  }
  const { error } = await connection.from("budget_item_amounts").upsert({ user_id: userId, item_id: itemId, from_month: fromMonth, amount }, { onConflict: "user_id,item_id,from_month" });
  check(error);
}

/** Deletes an item, its sub-items and their amounts (stopping keeps history; this removes it). */
export async function deleteItem(userId: string, id: string) {
  const connection = client();
  const { data: children } = await connection.from("budget_items").select("id").eq("user_id", userId).eq("parent_id", id);
  for (const itemId of [id, ...((children ?? []) as { id: string }[]).map((child) => child.id)]) {
    check((await connection.from("budget_item_amounts").delete().eq("user_id", userId).eq("item_id", itemId)).error);
    check((await connection.from("budget_items").delete().eq("user_id", userId).eq("id", itemId)).error);
  }
}

/** Adds a one-month extra. */
export async function addExtra(userId: string, extra: BudgetExtra) {
  const { error } = await client().from("budget_extras").insert({ user_id: userId, ...extra });
  check(error);
}

/** Deletes a one-month extra. */
export async function deleteExtra(userId: string, id: string) {
  const { error } = await client().from("budget_extras").delete().eq("user_id", userId).eq("id", id);
  check(error);
}

/** One month's hand-entered settings (salary, opening balance, ticked items), or defaults. */
export async function loadMonth(userId: string, month: string): Promise<BudgetMonth> {
  const { data, error } = await client().from("budget_months").select("month, salary, opening_balance, paid_by_hand").eq("user_id", userId).eq("month", month).limit(1);
  check(error);
  const row = ((data ?? []) as { salary: number | null; opening_balance: number | null; paid_by_hand: unknown }[])[0];
  return {
    month,
    salary: row?.salary == null ? null : Number(row.salary),
    openingBalance: row?.opening_balance == null ? null : Number(row.opening_balance),
    paidByHand: Array.isArray(row?.paid_by_hand) ? (row.paid_by_hand as unknown[]).filter((id): id is string => typeof id === "string") : [],
  };
}

/** Saves one month's hand-entered settings. */
export async function saveMonth(userId: string, monthRow: BudgetMonth) {
  const { error } = await client()
    .from("budget_months")
    .upsert({ user_id: userId, month: monthRow.month, salary: monthRow.salary, opening_balance: monthRow.openingBalance, paid_by_hand: monthRow.paidByHand, updated_at: new Date().toISOString() }, { onConflict: "user_id,month" });
  check(error);
}

/** Saves imported transactions; lines already saved (same key) are left as they are. Returns how many were new. */
export async function saveTransactions(userId: string, transactions: BudgetTransaction[]): Promise<number> {
  const connection = client();
  let added = 0;
  for (let start = 0; start < transactions.length; start += 500) {
    const rows = transactions.slice(start, start + 500).map((transaction) => ({
      user_id: userId,
      txn_key: transaction.key,
      account: transaction.account,
      occurred_on: transaction.date,
      description: transaction.description,
      merchant: transaction.merchant,
      amount: transaction.amount,
      direction: transaction.direction,
      category: transaction.category,
      item_id: null,
      balance: transaction.balance,
      sequence: transaction.sequence,
    }));
    const { data, error } = await connection.from("budget_transactions").upsert(rows, { onConflict: "user_id,txn_key", ignoreDuplicates: true }).select("txn_key");
    check(error);
    added += data?.length ?? 0;
  }
  return added;
}

/** One saved transaction, or null. */
export async function loadTransaction(userId: string, key: string): Promise<BudgetTransaction | null> {
  const { data, error } = await client().from("budget_transactions").select("txn_key, account, occurred_on, description, merchant, amount, direction, category, item_id, balance, sequence").eq("user_id", userId).eq("txn_key", key).limit(1);
  check(error);
  const row = ((data ?? []) as TransactionRow[])[0];
  return row ? toTransaction(row) : null;
}

/** Changes one transaction's category or the recurring item it pays. */
export async function updateTransaction(userId: string, key: string, patch: Partial<{ category: BudgetCategory; item_id: string | null }>) {
  const { error } = await client().from("budget_transactions").update(patch).eq("user_id", userId).eq("txn_key", key);
  check(error);
}

/** Deletes one transaction. */
export async function deleteTransaction(userId: string, key: string) {
  const { error } = await client().from("budget_transactions").delete().eq("user_id", userId).eq("txn_key", key);
  check(error);
}

/**
 * Saves a category rule and applies it to every saved transaction from the
 * same merchant. Returns how many transactions changed.
 */
export async function saveRule(userId: string, rule: CategoryRule, merchant: string): Promise<number> {
  const connection = client();
  const { error } = await connection.from("budget_rules").upsert({ user_id: userId, pattern: rule.pattern, category: rule.category, updated_at: new Date().toISOString() }, { onConflict: "user_id,pattern" });
  check(error);
  const { data, error: updateError } = await connection.from("budget_transactions").update({ category: rule.category }).eq("user_id", userId).eq("merchant", merchant).select("txn_key");
  check(updateError);
  return data?.length ?? 0;
}

/** Deletes a category rule (transactions keep their category). */
export async function deleteRule(userId: string, pattern: string) {
  const { error } = await client().from("budget_rules").delete().eq("user_id", userId).eq("pattern", pattern);
  check(error);
}
