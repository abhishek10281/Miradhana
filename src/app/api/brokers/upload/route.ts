import { NextResponse } from "next/server";
import { requireUser } from "@/lib/apiAuth";
import { BROKERS, demoOnly, isBrokerId, type BrokerId } from "@/lib/brokers";
import { casRemainder, validateCasUpload } from "@/lib/cas";
import { enabledDataSources } from "@/lib/config";
import { parseBrokerHoldingsCsv } from "@/lib/holdingsCsv";
import { savedHoldings } from "@/lib/portfolioDb";
import { brokerConnections, saveConnection } from "@/lib/brokerStore";
import { dropDemoBeforeSave, saveConsolidated } from "@/lib/brokerSync";
import { recordAudit } from "@/lib/auditDb";

export const dynamic = "force-dynamic";

/** Largest file accepted. */
const MAX_BODY_BYTES = 1_000_000;

/**
 * POST /api/brokers/upload: holdings from a broker that connects by file.
 * - Groww, Angel One: body `{ broker, csv }`, the holdings table the browser
 *   cut out of the broker's file (`holdingsTable`), or Miradhana's template (src/lib/holdingsCsv.ts, `parseBrokerHoldingsCsv`).
 *   Answers `{ saved, stocks, problems }`.
 * - CAS statement: body `{ broker: "cas", funds }`, the fund rows the browser
 *   read from the PDF (src/lib/cas.ts, `validateCasUpload`); anything shaped
 *   like a PAN or e-mail is refused. Only the part no connected broker counts
 *   is added (`casRemainder`). Answers `{ saved, funds, alreadyCounted, problems }`.
 * The upload replaces that broker's holdings; other brokers' stay. Saves the
 * connection (so later syncs keep these holdings) and a snapshot when
 * anything changed. 400 when nothing could be read or the broker doesn't take
 * uploads, 403 on the public demo, 409 before migration 0010. Part of the
 * `manual` data source.
 */
export async function POST(request: Request) {
  const user = await requireUser();
  if (user.error) return user.error;
  if (demoOnly(enabledDataSources())) return NextResponse.json({ error: "Saving is off on the demo. Run your own copy of Miradhana to save holdings." }, { status: 403 });
  const text = await request.text().catch(() => "");
  if (text.length > MAX_BODY_BYTES) return NextResponse.json({ error: "File too large." }, { status: 413 });
  let body: { broker?: unknown; csv?: unknown } = {};
  try {
    body = JSON.parse(text) as typeof body;
  } catch {
    return NextResponse.json({ error: "Body must be JSON: { broker, csv }." }, { status: 400 });
  }
  if (body.broker === "cas") return saveCas(user.email, text);
  const broker = isBrokerId(body.broker) ? BROKERS.find((candidate) => candidate.id === body.broker && candidate.method === "upload") : undefined;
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

/** Saves a CAS upload: checks the rows, keeps only what no connected broker counts, and replaces the earlier CAS part. */
async function saveCas(userId: string, raw: string) {
  const checked = validateCasUpload(raw);
  if ("error" in checked) return NextResponse.json({ error: checked.error }, { status: 400 });
  const existing = await brokerConnections(userId).catch(() => null);
  if (existing === null) return NextResponse.json({ error: "Apply migration 0010_brokers.sql first.", needsMigration: "0010_brokers.sql" }, { status: 409 });
  try {
    // Made-up demo funds mustn't count as "already at Zerodha": drop them before comparing.
    await dropDemoBeforeSave(userId);
    const saved = await savedHoldings(userId);
    const remainder = casRemainder(checked.funds, saved.funds);
    const broker: BrokerId = "cas";
    await saveConnection(userId, { id: broker, broker, method: "upload", status: "uploaded", lastSyncedAt: new Date() });
    const result = await saveConsolidated(userId, { reads: [{ broker, funds: remainder.funds, stocks: [] }], sips: null });
    if (!existing.some((connection) => connection.id === broker)) await recordAudit(userId, "broker_connected", { target: broker, detail: { method: "upload" } });
    const alreadyCounted = remainder.rows.filter((row) => row.alreadyAt.length).map((row) => ({ isin: row.fund.isin, folio: row.fund.folio, alreadyAt: row.alreadyAt, addedUnits: row.adds.units }));
    return NextResponse.json({ saved: result.saved, funds: remainder.funds.length, alreadyCounted, problems: [] });
  } catch {
    return NextResponse.json({ error: "Couldn't save the funds. Try again." }, { status: 502 });
  }
}
