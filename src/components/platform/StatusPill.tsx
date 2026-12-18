import type { CheckStatus } from "@/lib/setupCheck";

const TEXT: Record<CheckStatus, string> = { ok: "OK", missing: "Missing", warn: "Check", info: "Info" };

/** A small label for a setup check's status; the word carries the meaning, the colour only repeats it. */
export function StatusPill({ status }: { status: CheckStatus }) {
  const tone = status === "ok" ? " ok" : status === "warn" ? " warn" : status === "missing" ? " bad" : "";
  return <span className={`pill${tone}`}>{TEXT[status]}</span>;
}
