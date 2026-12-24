import type { ReactNode } from "react";
import { BrokerLogo } from "@/components/brokers/BrokerLogo";
import { inrFull } from "@/lib/format";
import { EXAMPLE_TAX, examplePlan, sharePath } from "@/lib/landing";
import { MoodSun } from "./MoodSun";

/** The pictures a landing page card can carry, one for each part of the app. */
export type PosterKind = "sips" | "budget" | "goal" | "sun" | "tax" | "lots" | "brokers";

const goalPath = sharePath(examplePlan(10_000_000, 15, 10).worthShare, 100, 70);
/** The one missed SIP among the dots. */
const MISSED_DOT = 15;

const ART: Record<PosterKind, ReactNode> = {
  sips: (
    <div className="poster-dots">
      {Array.from({ length: 24 }, (_, index) => (
        <i key={index} className={index === MISSED_DOT ? "missed" : ""} />
      ))}
    </div>
  ),
  budget: (
    <div className="poster-blocks">
      <b style={{ flexGrow: 62 }}>Bills</b>
      <b style={{ flexGrow: 24 }}>Spent</b>
      <b style={{ flexGrow: 20 }}>SIPs</b>
      <b style={{ flexGrow: 18 }}>Left</b>
    </div>
  ),
  goal: (
    <svg className="poster-goal" viewBox="0 0 100 100" preserveAspectRatio="none">
      <path className="fill" d={`${goalPath}L100 70L0 70Z`} transform="translate(0 30) scale(.62 1)" />
      <path d={goalPath} transform="translate(0 30) scale(.62 1)" />
      <path className="star" d="M62 16l3.7 10.300 10.300 3.700-10.300 3.700L62 44l-3.700-10.300-10.300-3.700 10.300-3.700z" />
    </svg>
  ),
  sun: <MoodSun mood={0.9} />,
  tax: (
    <div className="poster-tax">
      <span>New regime</span>
      <b>{inrFull(EXAMPLE_TAX.newRegime)}</b>
      <span>Old regime</span>
      <s>{inrFull(EXAMPLE_TAX.oldRegime)}</s>
    </div>
  ),
  lots: (
    <div className="poster-lots">
      {[100, 81, 55, 34, 11].map((width) => (
        <i key={width} style={{ width: `${width}%` }} />
      ))}
    </div>
  ),
  brokers: (
    <div className="poster-brokers">
      <BrokerLogo broker="zerodha" />
      <BrokerLogo broker="groww" />
      <BrokerLogo broker="indmoney" />
      <BrokerLogo broker="angelone" />
    </div>
  ),
};

/** One coloured card of the landing page: a title over a drawing of what that part of the app shows. */
export function Poster({ kind, title }: { kind: PosterKind; title: string }) {
  return (
    <div className={`poster poster-${kind}`}>
      <b className="poster-title">{title}</b>
      <div className="poster-art" aria-hidden>
        {ART[kind]}
      </div>
    </div>
  );
}
