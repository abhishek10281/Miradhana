"use client";

import { useState } from "react";
import type { CategoryRule } from "@/lib/budget";
import { budgetRequest } from "@/lib/budgetClient";

/** Category rules the person saved from corrections, with a way to forget each one. */
export function CategoryRules({ rules, reload }: { rules: CategoryRule[]; reload: () => Promise<void> }) {
  const [error, setError] = useState<string | null>(null);
  const forget = async (rule: CategoryRule) => {
    const outcome = await budgetRequest(`/api/budget/rules?pattern=${encodeURIComponent(rule.pattern)}`, "DELETE");
    setError(outcome.error);
    if (outcome.ok) await reload();
  };
  return (
    <section className="panel section" aria-labelledby="budget-rules-h">
      <div className="panel-head">
        <h2 id="budget-rules-h">Your category rules</h2>
        <span className="small mute">used for every import</span>
      </div>
      {rules.length ? (
        <div className="budget-rules">
          {rules.map((rule) => (
            <span key={rule.pattern} className="badge">
              &ldquo;{rule.pattern}&rdquo; → {rule.category}
              <button type="button" aria-label={`Forget the rule for ${rule.pattern}`} onClick={() => void forget(rule)}>
                ×
              </button>
            </span>
          ))}
        </div>
      ) : (
        <p className="small mute" style={{ margin: 0 }}>
          Change a transaction&apos;s category and choose &ldquo;Yes, always&rdquo; to save a rule. Built-in rules already know salary, SIPs (counted as savings), card bill payments, rent and common merchants.
        </p>
      )}
      {error && <p className="notice bad">{error}</p>}
    </section>
  );
}
