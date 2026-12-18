"use client";

import { ModulePage } from "@/components/ModulePage";
import { Budget } from "@/components/finance/budget/Budget";
import { Spending } from "@/components/finance/Spending";

/** Budget: the monthly budget (salary, fixed costs, statements, patterns) and earlier imported totals. */
export default function BudgetPage() {
  return (
    <ModulePage title="Budget" sub="Salary in, fixed costs out, and what's left to spend or invest this month.">
      <Budget />
      <Spending />
    </ModulePage>
  );
}
