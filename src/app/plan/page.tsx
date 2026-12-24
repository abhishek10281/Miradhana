"use client";

import { ModulePage } from "@/components/ModulePage";
import { SipPlanner } from "@/components/finance/SipPlanner";

/** Plan: what SIP you need by a date, whether your SIP gets you there, and the road ahead. */
export default function PlanPage() {
  return (
    <ModulePage title="Plan" sub="Your future wealth, worked out from what you've put in and the SIPs you run." startsFromPortfolio>
      <SipPlanner />
    </ModulePage>
  );
}
