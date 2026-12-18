"use client";

import { useId, useState } from "react";

/** Annual returns offered as one tap. */
const RETURN_PRESETS = [8, 10, 12];

/** The risk profile each preset stands for. */
const RISK_LABEL: Record<number, string> = { 8: "low risk", 10: "moderate", 12: "aggressive" };

/** Highest return a person can type, % a year. */
const MAX_CUSTOM_RETURN = 30;

/**
 * The typed return. What's typed is kept as text and saved only when it is a
 * number, so clearing the box to type a new rate doesn't save 0% (which would
 * also change the FI year and SWP). Leaving an empty box puts the last
 * saved rate back.
 */
function CustomRate({ rate, onChange }: { rate: number | null; onChange: (ratePercent: number) => void }) {
  const [typed, setTyped] = useState(rate == null ? "" : String(rate));
  return (
    <label className="row small" style={{ gap: 6, alignItems: "center" }}>
      <input
        className="cell-input"
        style={{ width: 80 }}
        type="number"
        min={0}
        max={MAX_CUSTOM_RETURN}
        step={0.5}
        inputMode="decimal"
        aria-label="Custom return % a year"
        value={typed}
        onChange={(event) => {
          setTyped(event.target.value);
          const typedRate = Number(event.target.value);
          if (event.target.value.trim() !== "" && Number.isFinite(typedRate)) onChange(Math.min(MAX_CUSTOM_RETURN, Math.max(0, typedRate)));
        }}
        onBlur={() => setTyped(rate == null ? "" : String(rate))}
      />
      % a year
    </label>
  );
}

/**
 * Plan: the annual return as a segmented control (8 / 10 / 12% and,
 * when `allowCustom`, a typed rate), styled like every other segmented
 * control so the selected rate is obvious. `rate` null means no single rate
 * is in use (rates by fund type), so nothing is selected.
 */
export function PlanReturnChoice({ rate, onChange, allowCustom = true, label = "Return a year" }: { rate: number | null; onChange: (ratePercent: number) => void; allowCustom?: boolean; label?: string }) {
  const labelId = useId();
  const [typingCustom, setTypingCustom] = useState(false);
  const isPreset = rate != null && RETURN_PRESETS.includes(rate);
  const customOn = allowCustom && rate != null && (typingCustom || !isPreset);
  return (
    <div className="plan-return-choice">
      <span className="small mute" id={labelId}>
        {label}
      </span>
      <div className="seg" role="group" aria-labelledby={labelId}>
        {RETURN_PRESETS.map((preset) => (
          <button
            key={preset}
            type="button"
            aria-pressed={!customOn && rate === preset}
            onClick={() => {
              setTypingCustom(false);
              onChange(preset);
            }}
          >
            {preset}%
          </button>
        ))}
        {allowCustom && (
          <button type="button" aria-pressed={customOn} onClick={() => setTypingCustom(true)}>
            Custom
          </button>
        )}
      </div>
      {customOn && <CustomRate rate={rate} onChange={onChange} />}
      {!customOn && rate != null && RISK_LABEL[rate] && <span className="small mute">{RISK_LABEL[rate]}</span>}
    </div>
  );
}
