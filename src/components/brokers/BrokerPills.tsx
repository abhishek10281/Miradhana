import { brokerDefinition, type BrokerId } from "@/lib/brokers";
import type { BrokerPart } from "@/lib/types";
import { inrFull } from "@/lib/format";

/** What one pill says when hovered: the broker's share of the holding, when known. */
const hoverText = (part: Partial<BrokerPart> & { broker: BrokerId }, unitWord: string) =>
  part.units == null || part.current == null
    ? `Held at ${brokerDefinition(part.broker).label}`
    : `Held at ${brokerDefinition(part.broker).label}: ${part.units.toLocaleString("en-IN", { maximumFractionDigits: 3 })} ${unitWord}, ${inrFull(part.current)} today`;

/**
 * Small pills saying which broker (or brokers) a fund or stock sits at, one
 * per broker, in registry order. Each pill is a coloured dot and the broker's
 * name, so the colour is never the only cue. Hovering shows that broker's
 * units and worth when the parts carry them.
 */
export function BrokerPills({ parts, unitWord = "units" }: { parts: (Partial<BrokerPart> & { broker: BrokerId })[]; unitWord?: string }) {
  if (!parts.length) return null;
  return (
    <span className="broker-pills">
      {parts.map((part) => (
        <span key={part.broker} className={`broker-pill broker-${part.broker}`} title={hoverText(part, unitWord)}>
          {brokerDefinition(part.broker).label}
        </span>
      ))}
    </span>
  );
}
