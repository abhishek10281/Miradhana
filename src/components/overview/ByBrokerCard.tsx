"use client";

import Link from "next/link";
import { usePortfolio } from "@/lib/portfolio";
import { brokerSplit } from "@/lib/brokers";
import { inr, inrFull } from "@/lib/format";

/**
 * Overview → By broker: what sits at each broker (funds and stocks together)
 * by value today, with its share of everything and how many holdings it has.
 * Shown when the portfolio spans two or more brokers.
 */
export function ByBrokerCard() {
  const portfolio = usePortfolio();
  const split = brokerSplit([...portfolio.funds, ...portfolio.stocks]);
  if (split.length < 2) return null;
  const largest = split[0]?.current || 1;
  return (
    <section className="panel section" aria-labelledby="bybroker-h">
      <div className="panel-head">
        <h2 id="bybroker-h">By broker</h2>
        <Link href="/settings#brokers" className="small">
          Manage brokers
        </Link>
      </div>
      <div className="stack" style={{ gap: 6 }} role="list" aria-label="Value today by broker">
        {split.map((share) => (
          <div className={`hbar broker-split-row broker-${share.broker}`} key={share.broker} role="listitem">
            <span className="small" style={{ fontWeight: 600 }}>
              <span className={`broker-pill broker-${share.broker}`}>{share.label}</span>
            </span>
            <span className="track" aria-hidden>
              <i style={{ width: `${(share.current / largest) * 100}%` }} />
            </span>
            <span className="v" title={`${inrFull(share.current)} today · ${inrFull(share.invested)} put in`}>
              <b>{share.share.toFixed(0)}%</b> <span className="mute">· {inr(share.current)}</span>
              <span className="small mute" style={{ display: "block" }}>
                {share.holdings} {share.holdings === 1 ? "holding" : "holdings"}
              </span>
            </span>
          </div>
        ))}
      </div>
      <p className="small mute" style={{ marginTop: 12, marginBottom: 0 }}>
        A fund or stock held at two brokers counts at both. Value today across {split.length} brokers: {inrFull(portfolio.current)}.
      </p>
    </section>
  );
}
