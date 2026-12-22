import { trendPath } from "@/lib/trend";

const WIDTH = 160;
const HEIGHT = 40;
const LINE_COLOR = { accent: "var(--accent)", gain: "var(--gain-line)", loss: "var(--loss-line)" };

/**
 * A small trend line beside a figure: shape only, no axes. `tone` is `gain` or
 * `loss` for a profit series and `accent` for anything else. `label` says in
 * words what the line shows. Draws nothing with fewer than two values.
 */
export function Sparkline({ values, tone, label }: { values: readonly number[]; tone: "accent" | "gain" | "loss"; label: string }) {
  const line = trendPath(values, WIDTH, HEIGHT);
  if (!line) return null;
  return (
    <svg className="spark" viewBox={`0 0 ${WIDTH} ${HEIGHT}`} preserveAspectRatio="none" role="img" aria-label={label}>
      <path d={`${line}L${WIDTH} ${HEIGHT}L0 ${HEIGHT}Z`} fill={LINE_COLOR[tone]} opacity={0.12} />
      <path d={line} fill="none" stroke={LINE_COLOR[tone]} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
