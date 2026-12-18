"use client";

import { ModulePage } from "@/components/ModulePage";
import { FinanceHistory } from "@/components/FinanceHistory";

/** History: SIPs by financial year, money in and out, SIP changes, redemptions and switches. */
export default function HistoryPage() {
  return (
    <ModulePage title="History" sub="Every SIP instalment by financial year, and how your money moved over time.">
      <FinanceHistory />
    </ModulePage>
  );
}
