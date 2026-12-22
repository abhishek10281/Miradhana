import { NextResponse } from "next/server";
import { requireUser } from "@/lib/apiAuth";
import { BROKERS, isBrokerId } from "@/lib/brokers";
import { parseBrokerHoldingsCsv } from "@/lib/holdingsCsv";
import { brokerConnections, saveConnection } from "@/lib/brokerStore";
import { saveConsolidated } from "@/lib/brokerSync";
import { recordAudit } from "@/lib/auditDb";

export const dynamic = "force-dynamic";

/** Largest file accepted. */
const MAX_BODY_BYTES = 1_000_000;

/**
 * POST /api/brokers/upload: holdings from a broker that connects by file
 * (Angel One). Body `{ broker, csv }`: the broker's holdings export, or
 * Miradhana's template (src/lib/holdingsCsv.ts, `parseBrokerHoldingsCsv`).
 * The file replaces that broker's holdings; other brokers' stay. Saves the
 * connection (so later syncs keep these holdings) and a snapshot when
 * anything changed. Answers `{ saved, stocks, problems }`; 400 when nothing
 * could be read or the broker doesn't take uploads, 409 before migration 0010.
 * Part of the `manual` data source.
 */
export async function POST(request: Request) {
  const user = await requireUser();
  if (user.error) return user.error;
  const text = await request.text().catch(() => "");
  if (text.length > MAX_BODY_BYTES) return NextResponse.json({ error: "File too large." }, { status: 413 });
  let body: { broker?: unknown; csv?: unknown } = {};
  try {
    body = JSON.parse(text) as typeof body;
  } catch {
    return NextResponse.json({ error: "Body must be JSON: { broker, csv }." }, { status: 400 });
  }
  const broker = isBrokerId(body.broker) ? BROKERS.find((candidate) => candidate.id === body.broker && candidate.method === "upload" && !candidate.planned) : undefined;
  if (!broker) return NextResponse.json({ error: "That broker doesn't take uploads." }, { status: 400 });
  const parsed = parseBrokerHoldingsCsv(String(body.csv ?? ""));
  if (!parsed.stocks.length) return NextResponse.json({ error: parsed.problems[0] ?? "No holdings in the file.", problems: parsed.problems }, { status: 400 });
  const existing = await brokerConnections(user.email).catch(() => null);
  if (existing === null) return NextResponse.json({ error: "Apply migration 0010_brokers.sql first.", needsMigration: "0010_brokers.sql" }, { status: 409 });
  try {
    await saveConnection(user.email, { id: broker.id, broker: broker.id, method: "upload", status: "uploaded", lastSyncedAt: new Date() });
    const result = await saveConsolidated(user.email, { reads: [{ broker: broker.id, funds: [], stocks: parsed.stocks }], sips: null });
    if (!existing.some((connection) => connection.id === broker.id)) await recordAudit(user.email, "broker_connected", { target: broker.id, detail: { method: "upload" } });
    return NextResponse.json({ saved: result.saved, stocks: parsed.stocks.length, problems: parsed.problems });
  } catch {
    return NextResponse.json({ error: "Couldn't save the holdings. Try again." }, { status: 502 });
  }
}
