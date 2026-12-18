"use client";

import { useMfPlans } from "@/lib/useMfPlans";
import { RecordedTransactions } from "./RecordedTransactions";

/**
 * History → Redemptions and switches: every SWP/STP transaction
 * recorded from Coin, typed in or pasted (plans and recording live in
 * Insights). Hidden until something is recorded or when migration 0009 is missing.
 */
export function WithdrawalHistory() {
  const { data } = useMfPlans();
  if (!data || !data.configured || data.needsMigration || data.error || !data.transactions.length) return null;
  return (
    <div className="panel">
      <h2>Redemptions and switches</h2>
      <p className="small mute" style={{ marginTop: 0 }}>
        SWP and STP instalments recorded from Coin or added by hand. Plans and recording are in Insights.
      </p>
      <RecordedTransactions transactions={data.transactions} plans={data.plans} />
    </div>
  );
}
