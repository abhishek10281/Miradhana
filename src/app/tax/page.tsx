"use client";

import { ModulePage } from "@/components/ModulePage";
import { TaxYear } from "@/components/finance/tax/TaxYear";

/** Tax: this financial year's income tax under both regimes. */
export default function TaxPage() {
  return (
    <ModulePage title="Tax" sub="This year's income tax under both regimes, from your salary slips, gains and deductions.">
      <TaxYear />
    </ModulePage>
  );
}
