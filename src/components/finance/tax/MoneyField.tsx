"use client";

/** One rupee input for the Tax tab's forms: a label, the amount (blank for 0) and an optional hint. */
export function MoneyField({ label, value, onChange, hint }: { label: string; value: number; onChange: (amount: number) => void; hint?: string }) {
  return (
    <label className="field tax-field">
      <span>{label}</span>
      <input type="number" min={0} step="any" inputMode="numeric" value={value || ""} placeholder="0" onChange={(event) => onChange(Math.max(0, Number(event.target.value) || 0))} />
      {hint && <small className="mute">{hint}</small>}
    </label>
  );
}
