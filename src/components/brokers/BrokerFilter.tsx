"use client";

import { brokerDefinition, chosenBroker, type BrokerId } from "@/lib/brokers";

/**
 * Chips above a holdings list to show one broker at a time ("All brokers"
 * first). Shown only when the holdings sit at two or more brokers. A chosen
 * broker that no longer holds anything reads as "All brokers".
 */
export function BrokerFilter({ brokers, value, onChange, label = "Broker" }: { brokers: BrokerId[]; value: BrokerId | "all"; onChange: (broker: BrokerId | "all") => void; label?: string }) {
  if (brokers.length < 2) return null;
  const chosen = chosenBroker(value, brokers);
  return (
    <div className="broker-filter" role="group" aria-label={`${label} filter`}>
      <span>{label}</span>
      <div className="chips">
        <button type="button" className={`chip broker-chip all${chosen === "all" ? " on" : ""}`} aria-pressed={chosen === "all"} onClick={() => onChange("all")}>
          All brokers
        </button>
        {brokers.map((broker) => (
          <button key={broker} type="button" className={`chip broker-chip broker-${broker}${chosen === broker ? " on" : ""}`} aria-pressed={chosen === broker} onClick={() => onChange(broker)}>
            {brokerDefinition(broker).label}
          </button>
        ))}
      </div>
    </div>
  );
}
