"use client";

import { fmtDate, inrFull, parseISO } from "@/lib/format";
import { splitName } from "@/lib/fundInsights";
import type { MfPlan, PlanTransaction } from "@/lib/mfWithdrawals";

const KIND_LABEL: Record<PlanTransaction["kind"], string> = { redemption: "Redemption", switch_out: "Switch out", switch_in: "Switch in" };
const SOURCE_LABEL: Record<PlanTransaction["source"], string> = { coin: "Coin", manual: "typed in", paste: "pasted" };
const units = (amount: number) => amount.toLocaleString("en-IN", { maximumFractionDigits: 3 });

/**
 * Recorded redemptions and switches (newest first) as a table: date, fund,
 * type and the plan it belongs to, amount, units and NAV, and where it came
 * from. Rows typed in or pasted can be removed when `onDelete` is given.
 */
export function RecordedTransactions({ transactions, plans, limit, onDelete }: { transactions: PlanTransaction[]; plans: MfPlan[]; limit?: number; onDelete?: (transaction: PlanTransaction) => void }) {
  const shown = limit ? transactions.slice(0, limit) : transactions;
  const planLabel = (planId: string | null) => {
    const plan = plans.find((candidate) => candidate.id === planId);
    return plan ? ` · ${plan.kind.toUpperCase()}` : "";
  };
  if (!transactions.length) return <p className="small mute">Nothing recorded yet.</p>;
  return (
    <div className="scroll">
      <table className="log-table wide">
        <thead>
          <tr>
            <th>Date</th>
            <th>Fund</th>
            <th>Type</th>
            <th className="num">Amount</th>
            <th className="num">Units</th>
            <th className="num">NAV</th>
            <th>From</th>
            {onDelete && <th aria-label="Actions" />}
          </tr>
        </thead>
        <tbody>
          {shown.map((transaction) => (
            <tr key={`${transaction.order_id}|${transaction.kind}`}>
              <td className="nowrap">{fmtDate(parseISO(transaction.traded_on))}</td>
              <td>{splitName(transaction.fund).short}</td>
              <td className="small nowrap">
                {KIND_LABEL[transaction.kind]}
                <span className="mute">{planLabel(transaction.plan_id)}</span>
              </td>
              <td className="num">{inrFull(transaction.amount)}</td>
              <td className="num" data-hide-sm>{transaction.units == null ? "—" : units(transaction.units)}</td>
              <td className="num" data-hide-sm>{transaction.nav == null ? "—" : transaction.nav.toFixed(2)}</td>
              <td className="small mute" data-hide-sm>{SOURCE_LABEL[transaction.source]}</td>
              {onDelete && (
                <td className="log-action">
                  {transaction.source !== "coin" && (
                    <button type="button" className="btn ghost sm" onClick={() => onDelete(transaction)} aria-label={`Remove ${KIND_LABEL[transaction.kind]} on ${transaction.traded_on}`}>
                      Remove
                    </button>
                  )}
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
      {limit && transactions.length > limit && <p className="small mute">Showing the latest {limit} of {transactions.length}. History lists them all.</p>}
    </div>
  );
}
