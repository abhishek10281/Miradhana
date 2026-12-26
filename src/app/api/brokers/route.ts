import { NextResponse, type NextRequest } from "next/server";
import { dataSourcesFor, requireUser } from "@/lib/apiAuth";
import { dbConfigured } from "@/lib/db";
import { encryptionConfigured } from "@/lib/crypto";
import { connectorCatalog, demoOnly, type BrokerId } from "@/lib/brokers";
import { brokerConnections, removeConnection } from "@/lib/brokerStore";
import { connectionViews, saveConsolidated } from "@/lib/brokerSync";
import { deleteSession } from "@/lib/kite";
import { getKite, removeKite } from "@/lib/kiteStore";
import { getMcp, removeMcp } from "@/lib/kiteMcpStore";
import { orUnreadable } from "@/lib/unreadablePortfolio";
import { recordAudit } from "@/lib/auditDb";

export const dynamic = "force-dynamic";

/** Settings → Brokers in one answer: the person's connections, every connector with its state on this install, and whether it's the demo. */
async function brokersAnswer({ email, demo }: { email: string; demo?: boolean }) {
  const sources = dataSourcesFor({ demo });
  const { connections, needsMigration } = await connectionViews(email);
  return {
    connections,
    connectors: connectorCatalog(sources, connections.map((connection) => connection.id)),
    demo: demoOnly(sources),
    needsMigration: needsMigration ? "0010_brokers.sql" : null,
    ready: { database: dbConfigured(), encryption: encryptionConfigured() },
  };
}

/**
 * GET /api/brokers: the signed-in person's broker connections (Zerodha's quick
 * connect and own app, MCP brokers such as INDmoney, uploads such as Groww and Angel One,
 * manual entry), each with its status, account, last sync and holdings in the
 * current portfolio; every connector (`connectors`) with whether this install
 * switches it on and whether it's connected; `demo` on a demo-only install,
 * where made-up connections are listed instead. 503 when the saved portfolio
 * can't be read.
 */
export async function GET() {
  const user = await requireUser();
  if (user.error) return user.error;
  return orUnreadable(async () => NextResponse.json(await brokersAnswer(user)));
}

/**
 * DELETE /api/brokers?id=: disconnects one connection and forgets its tokens
 * (`zerodha-mcp`, `zerodha-app`, `groww`, `angelone`, or `manual` to remove
 * manual holdings). Its holdings leave the current portfolio unless the same
 * broker is still connected another way; earlier snapshots keep them.
 * Answers the same as GET.
 */
export async function DELETE(request: NextRequest) {
  const user = await requireUser();
  if (user.error) return user.error;
  const id = request.nextUrl.searchParams.get("id") ?? "";
  const drop: BrokerId[] = [];
  if (id === "zerodha-mcp") {
    await removeMcp(user.email);
    if (!(await getKite(user.email).catch(() => "unknown"))) drop.push("zerodha");
    await recordAudit(user.email, "kite_disconnected", { target: "mcp", detail: { forgotAccount: true } });
  } else if (id === "zerodha-app") {
    const kite = await getKite(user.email).catch(() => null);
    if (kite?.token) await deleteSession(kite.apiKey, kite.token);
    await removeKite(user.email);
    if (!(await getMcp(user.email).catch(() => "unknown"))) drop.push("zerodha");
    await recordAudit(user.email, "kite_disconnected", { target: "app", detail: { forgotKeys: true } });
  } else if (id === "manual") {
    drop.push("manual");
  } else {
    const connection = (await brokerConnections(user.email).catch(() => null))?.find((candidate) => candidate.id === id);
    if (!connection) return NextResponse.json({ error: "No such connection." }, { status: 404 });
    await removeConnection(user.email, connection.id);
    drop.push(connection.broker);
    await recordAudit(user.email, "broker_disconnected", { target: connection.broker });
  }
  try {
    await saveConsolidated(user.email, { reads: [], sips: null, drop });
  } catch {
    return NextResponse.json({ error: "Disconnected, but the portfolio couldn't be updated. Refresh to try again." }, { status: 502 });
  }
  return NextResponse.json(await brokersAnswer(user));
}
