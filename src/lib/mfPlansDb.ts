import "server-only";
import { db } from "@/lib/db";
import { matchToPlans, transactionsToSave, type MfPlan, type PlanTransaction } from "@/lib/mfWithdrawals";

/**
 * Database access for SWP/STP plans and recorded redemptions and switches
 * (`mf_plans`, `mf_plan_transactions`, migration 0009). Every call is for one
 * user. Callers turn a missing-table error into "run migration 0009" with
 * `missingPlanTables` from src/lib/mfWithdrawals.ts.
 */

const PLAN_COLUMNS = "id, kind, from_fund_id, from_fund, to_fund_id, to_fund, amount, units, day_of_month, starts_on, ends_on, status";
const TRANSACTION_COLUMNS = "order_id, kind, traded_on, fund_id, fund, amount, units, nav, plan_id, source";

const client = () => {
  const connection = db();
  if (!connection) throw new Error("database not configured");
  return connection;
};
/** Dates as YYYY-MM-DD whatever the driver hands back. */
const day = (value: unknown) => (value == null ? null : String(value).slice(0, 10));

/** Every plan for one user, oldest first. */
export async function loadPlans(userId: string): Promise<MfPlan[]> {
  const { data, error } = await client().from("mf_plans").select(PLAN_COLUMNS).eq("user_id", userId).order("created_at", { ascending: true }).limit(500);
  if (error) throw new Error(error.message);
  return ((data ?? []) as MfPlan[]).map((plan) => ({ ...plan, starts_on: day(plan.starts_on)!, ends_on: day(plan.ends_on) }));
}

/** Every recorded redemption and switch for one user, newest first. */
export async function loadTransactions(userId: string): Promise<PlanTransaction[]> {
  const { data, error } = await client().from("mf_plan_transactions").select(TRANSACTION_COLUMNS).eq("user_id", userId).order("traded_on", { ascending: false }).limit(5000);
  if (error) throw new Error(error.message);
  return ((data ?? []) as PlanTransaction[]).map((transaction) => ({ ...transaction, traded_on: day(transaction.traded_on)! }));
}

/** Add a plan, or replace the one with the same id. */
export async function savePlan(userId: string, plan: MfPlan): Promise<void> {
  const { error } = await client()
    .from("mf_plans")
    .upsert({ user_id: userId, ...plan, updated_at: new Date().toISOString() }, { onConflict: "user_id,id" });
  if (error) throw new Error(error.message);
}

/** Remove one plan. Its recorded transactions stay (they happened), no longer tied to it. */
export async function deletePlan(userId: string, planId: string): Promise<void> {
  const connection = client();
  const { error } = await connection.from("mf_plans").delete().eq("user_id", userId).eq("id", planId);
  if (error) throw new Error(error.message);
  await connection.from("mf_plan_transactions").update({ plan_id: null }).eq("user_id", userId).eq("plan_id", planId);
}

/**
 * Save recorded transactions: tie each to its plan where only one fits, then
 * write only rows that are new or changed. Returns how many were written and
 * how many were already saved as they are.
 */
export async function saveTransactions(userId: string, incoming: PlanTransaction[]): Promise<{ written: number; unchanged: number }> {
  if (!incoming.length) return { written: 0, unchanged: 0 };
  const connection = client();
  const plans = await loadPlans(userId);
  const matched = matchToPlans(incoming, plans);
  const saved: Partial<PlanTransaction>[] = [];
  const orderIds = [...new Set(matched.map((transaction) => transaction.order_id))];
  for (let start = 0; start < orderIds.length; start += 200) {
    const { data, error } = await connection.from("mf_plan_transactions").select(TRANSACTION_COLUMNS).eq("user_id", userId).in("order_id", orderIds.slice(start, start + 200));
    if (error) throw new Error(error.message);
    saved.push(...((data ?? []) as Partial<PlanTransaction>[]));
  }
  // A row already tied to a plan by hand keeps that plan.
  const savedPlan = new Map(saved.map((row) => [`${row.order_id}|${row.kind}`, row.plan_id ?? null]));
  const withPlans = matched.map((transaction) => ({ ...transaction, plan_id: transaction.plan_id ?? savedPlan.get(`${transaction.order_id}|${transaction.kind}`) ?? null }));
  const rows = transactionsToSave(withPlans, saved).map((transaction) => ({ user_id: userId, ...transaction, updated_at: new Date().toISOString() }));
  for (let start = 0; start < rows.length; start += 500) {
    const { error } = await connection.from("mf_plan_transactions").upsert(rows.slice(start, start + 500), { onConflict: "user_id,order_id,kind" });
    if (error) throw new Error(error.message);
  }
  return { written: rows.length, unchanged: incoming.length - rows.length };
}

/** Remove one recorded transaction (only rows typed in or pasted; Coin rows would come back on the next recording). */
export async function deleteTransaction(userId: string, orderId: string, kind: string): Promise<number> {
  const { data, error } = await client().from("mf_plan_transactions").delete().eq("user_id", userId).eq("order_id", orderId).eq("kind", kind).in("source", ["manual", "paste"]).select("order_id");
  if (error) throw new Error(error.message);
  return (data ?? []).length;
}
