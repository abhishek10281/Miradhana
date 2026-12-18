"use client";

import { ModulePage } from "@/components/ModulePage";
import { Insights } from "@/components/finance/Insights";

/** Insights: returns, rebalancing, the financial-independence year, SIP checks and withdrawal plans. */
export default function InsightsPage() {
  return (
    <ModulePage title="Insights" sub="Returns since tracking, rebalancing, when you could stop working, and what to check before you sell." needsPortfolio>
      <Insights />
    </ModulePage>
  );
}
