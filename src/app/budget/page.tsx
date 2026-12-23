"use client";

import { ModulePage } from "@/components/ModulePage";
import { Budget } from "@/components/finance/budget/Budget";

/** Budget: the monthly budget (salary, fixed costs, statements, patterns) and earlier imported totals. */
export default function BudgetPage() {
  return (
    <ModulePage title="Budget" sub="Salary in, fixed costs out, and what's left to spend or invest this month.">
      <Budget />
    </ModulePage>
  );
}
