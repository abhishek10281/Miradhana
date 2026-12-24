import "server-only";
import { enabledDataSources, growwMcpUrl, indmoneyMcpUrl } from "@/lib/config";
import { KiteError, fetchMfOrders, fetchPortfolio, mapFunds, mapSips, mapStocks } from "@/lib/kite";
import { clearSession, getKite, markSynced, tokenValid } from "@/lib/kiteStore";
import { fetchPortfolioViaMcp } from "@/lib/kiteMcp";
import { clearMcp, getMcp, markMcpSynced, mcpValid } from "@/lib/kiteMcpStore";
import { McpError, discoverAuth, fetchMcpHoldings, refreshAccessToken } from "@/lib/mcpClient";
import { db } from "@/lib/db";
import { dropDemoHoldings } from "@/lib/demoSeed";
import { saveOrders } from "@/lib/mfOrdersDb";
import { categoryOverrides, knownSips, maybeSnapshot, savedHoldings } from "@/lib/portfolioDb";
import { brokerConnections, updateConnection, type StoredConnection } from "@/lib/brokerStore";
import {
  BROKERS,
  brokerParts,
  brokerDefinition,
  brokerSplit,
  consolidate,
  demoConnections,
  demoOnly,
  isBrokerId,
  leftOutNote,
  snapshotSource,
  tokenStatus,
  type BrokerConnectionView,
  type BrokerId,
  type BrokerRead,
} from "@/lib/brokers";
import type { PortfolioPayload, SipInfo, StockHolding } from "@/lib/portfolioData";
import type { Holding } from "@/lib/types";

/**
 * Brokers' adapters and the consolidated sync behind `/api/portfolio` and
 * `/api/brokers`. Each adapter reads one broker and returns holdings in
 * Miradhana's shape, tagged with the broker:
 *
 * - **Zerodha**: the person's own Kite Connect app when it's logged in (adds
 *   SIPs and fund orders), otherwise Kite quick connect (Kite MCP).
 * - **Groww** (and any other `mcp-oauth` broker): the broker's MCP server,
 *   holdings tools found at run time (src/lib/mcpClient.ts), the token
 *   refreshed when the server gave a refresh token.
 * - **Uploads** (Angel One's holdings CSV): nothing to read live; their
 *   holdings stay from the last upload.
 *
 * Every read merges into one snapshot (`consolidate`): brokers read now
 * replace their holdings, connected brokers that weren't read keep theirs.
 */

type KiteStatus = PortfolioPayload["kite"];

/** Where an MCP broker's server is. */
const MCP_SERVERS: Partial<Record<BrokerId, () => string>> = { groww: growwMcpUrl, indmoney: indmoneyMcpUrl };

/** The MCP server URL for a broker that connects with MCP OAuth (Zerodha has its own route). */
const mcpServerFor = (broker: BrokerId): string | null => MCP_SERVERS[broker]?.() ?? null;

/** True when one of the data sources that offer this broker is on for the install. */
const sourceOn = (broker: BrokerId) => brokerDefinition(broker).dataSources.some((source) => enabledDataSources().includes(source));

/**
 * The broker and its MCP server when `value` names a broker someone can sign
 * in to from Settings → Brokers on this install (MCP OAuth, its data source
 * on; Zerodha keeps its own Kite routes), otherwise null.
 */
export function signInBroker(value: string): { broker: BrokerId; serverUrl: string } | null {
  if (!isBrokerId(value) || value === "zerodha" || brokerDefinition(value).method !== "mcp-oauth" || !sourceOn(value)) return null;
  const serverUrl = mcpServerFor(value);
  return serverUrl ? { broker: value, serverUrl } : null;
}

const shortMessage = (error: unknown, fallback: string) => (error instanceof Error && error.message ? error.message.slice(0, 160) : fallback);

/** What Zerodha's adapter returned: holdings (or none), SIPs from the own app, and the Kite status for the banner. */
interface ZerodhaRead {
  read: BrokerRead | null;
  sips: Record<string, SipInfo> | null;
  via?: "app" | "mcp";
  kite: KiteStatus;
  kiteMessage?: string;
  /** after the snapshot is saved: record the sync where Kite keeps it */
  afterSave: (saved: boolean) => Promise<void>;
}

/** Zerodha: own Kite app first (it also gives SIPs and fund orders), quick connect second, as before brokers. */
async function readZerodha(userId: string): Promise<ZerodhaRead> {
  const sources = enabledDataSources();
  let kite: KiteStatus = sources.includes("kite") || sources.includes("kite-mcp") ? "no-keys" : "unavailable";
  let kiteMessage: string | undefined;
  const nothing = async () => undefined;
  const kiteApp = sources.includes("kite") ? await getKite(userId).catch(() => null) : null;
  if (kiteApp && !tokenValid(kiteApp)) kite = "expired";
  if (kiteApp && tokenValid(kiteApp)) {
    try {
      const raw = await fetchPortfolio(kiteApp.apiKey, kiteApp.token!);
      const overrides = await categoryOverrides(userId);
      return {
        read: { broker: "zerodha", funds: mapFunds(raw.fundHoldings, overrides), stocks: mapStocks(raw.stockHoldings) },
        sips: mapSips(raw.sips),
        via: "app",
        kite: "live",
        afterSave: async (saved) => {
          // Kite only lists the last 7 days of fund orders: keep each new or changed one for SIP history.
          const ordersWritten = await fetchMfOrders(kiteApp.apiKey, kiteApp.token!)
            .then((result) => saveOrders(userId, result))
            .catch(() => 0);
          if (saved || ordersWritten) await markSynced(userId);
        },
      };
    } catch (error) {
      if (error instanceof KiteError && error.needsLogin) {
        await clearSession(userId);
        kite = "expired";
      } else {
        kite = "error";
        kiteMessage = shortMessage(error, "Kite didn't respond");
      }
    }
  }
  const mcp = sources.includes("kite-mcp") ? await getMcp(userId).catch(() => null) : null;
  if (mcp && !mcpValid(mcp) && kite !== "error") kite = "expired";
  if (mcp && mcpValid(mcp)) {
    try {
      const raw = await fetchPortfolioViaMcp(mcp.token!);
      const overrides = await categoryOverrides(userId);
      const kiteUserName = raw.profile.user_name ?? raw.profile.user_shortname;
      const profileChanged = mcp.kiteUserId !== raw.profile.user_id || mcp.kiteUserName !== kiteUserName;
      return {
        read: { broker: "zerodha", funds: mapFunds(raw.fundHoldings, overrides), stocks: mapStocks(raw.stockHoldings) },
        // Kite MCP has no SIP list: snapshot without SIPs (so none look cancelled) and show the last known ones.
        sips: null,
        via: "mcp",
        kite: "live",
        afterSave: async (saved) => {
          if (saved || profileChanged) await markMcpSynced(userId, raw.profile.user_id, kiteUserName);
        },
      };
    } catch (error) {
      if (error instanceof McpError && error.needsLogin) {
        await clearMcp(userId);
        kite = "expired";
      } else {
        kite = "error";
        kiteMessage = shortMessage(error, "Kite didn't respond");
      }
    }
  }
  return { read: null, sips: null, kite, kiteMessage, afterSave: nothing };
}

/** A token that is still good, refreshing it first when it has expired and a refresh token is there. Null when the person must sign in again. */
async function usableToken(userId: string, connection: StoredConnection, serverUrl: string, force = false): Promise<string | null> {
  const expired = connection.expiresAt ? new Date(connection.expiresAt).getTime() <= Date.now() + 30_000 : false;
  if (connection.accessToken && !expired && !force) return connection.accessToken;
  if (!connection.refreshToken || !connection.clientId) return null;
  try {
    const token = await refreshAccessToken(await discoverAuth(serverUrl), { refreshToken: connection.refreshToken, clientId: connection.clientId });
    const expiresAt = token.expiresIn ? new Date(Date.now() + token.expiresIn * 1000) : null;
    await updateConnection(userId, connection.id, { accessToken: token.accessToken, refreshToken: token.refreshToken ?? connection.refreshToken, expiresAt });
    return token.accessToken;
  } catch {
    return null;
  }
}

/** What `readMcpBroker` read: the holdings, and the connection and note it saved, so a sync can add what consolidating left out. */
interface McpBrokerRead {
  read: BrokerRead;
  connectionId: string;
  detail: string | null;
}

/** An MCP broker (Groww, INDmoney): read its holdings, record how it went on the connection, and return them (null when nothing could be read). */
async function readMcpBroker(userId: string, connection: StoredConnection): Promise<McpBrokerRead | null> {
  const serverUrl = connection.serverUrl ?? mcpServerFor(connection.broker);
  const label = brokerDefinition(connection.broker).label;
  if (!serverUrl) return null;
  const signedOut = () => updateConnection(userId, connection.id, { status: "expired", statusDetail: `Sign in to ${label} again.`, accessToken: null });
  let token = await usableToken(userId, connection, serverUrl);
  if (!token) {
    await signedOut();
    return null;
  }
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const holdings = await fetchMcpHoldings(serverUrl, token, label, brokerDefinition(connection.broker).showsLinkedAccounts ? connection.broker : null);
      const notes = [
        holdings.unpriced ? `${label} sent no price for ${holdings.unpriced} holding${holdings.unpriced === 1 ? "" : "s"}; valued at cost until it does.` : "",
        holdings.skipped ? `Left out ${holdings.skipped} holding${holdings.skipped === 1 ? "" : "s"} Miradhana doesn't track yet, such as US stocks or deposits.` : "",
      ].filter(Boolean);
      const detail = notes.length ? notes.join(" ") : null;
      await updateConnection(userId, connection.id, { status: "connected", statusDetail: detail, accountId: holdings.account.id, accountName: holdings.account.name, lastSyncedAt: new Date() });
      return { read: { broker: connection.broker, funds: holdings.funds, stocks: holdings.stocks, linked: holdings.linked, unsure: holdings.unsure }, connectionId: connection.id, detail };
    } catch (error) {
      if (error instanceof McpError && error.needsLogin && attempt === 0) {
        token = await usableToken(userId, connection, serverUrl, true);
        if (token) continue;
        await signedOut();
        return null;
      }
      if (error instanceof McpError && error.code === "no-holdings-tool") await updateConnection(userId, connection.id, { status: "no-holdings-tool", statusDetail: error.message });
      else await updateConnection(userId, connection.id, { status: "error", statusDetail: shortMessage(error, `${label} didn't answer.`) });
      return null;
    }
  }
  return null;
}

/** The brokers whose saved holdings a sync keeps when it doesn't read them: every connected broker (signed in or not) and manual entry. */
async function keptBrokers(userId: string, connections: StoredConnection[]): Promise<Set<BrokerId>> {
  const sources = enabledDataSources();
  const keep = new Set<BrokerId>(["manual"]);
  const [kiteApp, mcp] = await Promise.all([sources.includes("kite") ? getKite(userId).catch(() => null) : null, sources.includes("kite-mcp") ? getMcp(userId).catch(() => null) : null]);
  if (kiteApp || mcp) keep.add("zerodha");
  for (const connection of connections) keep.add(connection.broker);
  return keep;
}

/** Outside the public demo, drops the demo's made-up stocks and funds (`dropDemoHoldings`), so a real save starts from real data only and they never sit next to real ones. */
export async function dropDemoBeforeSave(userId: string): Promise<void> {
  if (!demoOnly(enabledDataSources())) await dropDemoHoldings(db(), userId);
}

/**
 * Saves fresh reads as one consolidated snapshot (only when something
 * changed): `reads` replace their brokers' holdings, every other broker keeps
 * its last saved holdings (connected or not: holdings pushed with the Kite
 * sync token have no stored connection, and a broker that is signed out never
 * looks sold), and brokers in `drop` lose theirs (a disconnect). Outside the
 * public demo, the made-up stocks and funds the demo seeded are dropped first
 * (`dropDemoHoldings`), so the first real save starts from real data only.
 * Throws, saving nothing, when what is saved now can't be read: the brokers
 * not in `reads` would otherwise look sold.
 * Used by the live sync, CSV imports and uploads, the Kite sync token ingest
 * and disconnecting a broker.
 */
export async function saveConsolidated(userId: string, options: { reads: BrokerRead[]; sips: Record<string, SipInfo> | null; drop?: BrokerId[]; now?: Date }) {
  await dropDemoBeforeSave(userId);
  const connections = (await brokerConnections(userId).catch(() => null)) ?? [];
  const keep = await keptBrokers(userId, connections);
  const saved = await savedHoldings(userId);
  for (const holding of [...saved.funds, ...saved.stocks]) for (const part of brokerParts(holding)) keep.add(part.broker);
  for (const broker of options.drop ?? []) keep.delete(broker);
  const merged = consolidate(saved, options.reads, keep);
  const result = await maybeSnapshot(userId, options.now ?? new Date(), merged.funds, merged.stocks, options.sips, options.reads.length ? snapshotSource(options.reads) : "brokers");
  return { ...result, funds: merged.funds, stocks: merged.stocks, leftOut: merged.leftOut };
}

/** What a sync of every live connection gave `/api/portfolio`. */
export interface SyncResult {
  /** true when at least one broker was read just now */
  live: boolean;
  funds: Holding[];
  stocks: StockHolding[];
  sips: Record<string, SipInfo>;
  via?: "app" | "mcp";
  kite: KiteStatus;
  kiteMessage?: string;
  liveBrokers: BrokerId[];
  saved: boolean;
}

/**
 * Reads every broker that can be read now (or only the connection `only`),
 * Zerodha and the MCP brokers in parallel, and saves the consolidated
 * portfolio when something changed. With nothing read, `live` is false and
 * the caller shows the last snapshot.
 */
export async function syncBrokers(userId: string, options: { only?: string } = {}): Promise<SyncResult> {
  const now = new Date();
  const only = options.only;
  const connections = (await brokerConnections(userId).catch(() => null)) ?? [];
  const mcpConnections = connections.filter((connection) => connection.method === "mcp-oauth" && sourceOn(connection.broker) && (!only || only === connection.id));
  const [zerodha, ...others] = await Promise.all([
    !only || only.startsWith("zerodha") ? readZerodha(userId) : Promise.resolve<ZerodhaRead>({ read: null, sips: null, kite: "unavailable", afterSave: async () => undefined }),
    ...mcpConnections.map((connection) => readMcpBroker(userId, connection)),
  ]);
  const mcpReads = others.filter((other): other is McpBrokerRead => other !== null);
  const reads = [zerodha.read, ...mcpReads.map((other) => other.read)].filter((read): read is BrokerRead => read !== null);
  if (!reads.length) return { live: false, funds: [], stocks: [], sips: {}, kite: zerodha.kite, kiteMessage: zerodha.kiteMessage, liveBrokers: [], saved: false };
  const result = await saveConsolidated(userId, { reads, sips: zerodha.sips, now });
  await zerodha.afterSave(result.saved);
  await Promise.all(
    mcpReads.map((other) => {
      const note = leftOutNote(result.leftOut, other.read.broker);
      return note ? updateConnection(userId, other.connectionId, { statusDetail: [other.detail, note].filter(Boolean).join(" ") }) : undefined;
    }),
  );
  return {
    live: true,
    funds: result.funds,
    stocks: result.stocks,
    sips: zerodha.sips ?? (await knownSips(userId)),
    via: zerodha.via,
    kite: zerodha.kite,
    kiteMessage: zerodha.kiteMessage,
    liveBrokers: BROKERS.map((broker) => broker.id).filter((broker) => reads.some((read) => read.broker === broker)),
    saved: result.saved,
  };
}

const accountLabel = (id: string | null, name: string | null) => (id ? `${name ? `${name} ` : ""}(${id})` : name);

/**
 * Every connection as Settings → Brokers lists it: Zerodha's quick connect
 * and own app, each MCP broker and upload, manual entry when it holds
 * anything, and made-up connections on a demo install with none of its own.
 * `null` connections means migration 0010 isn't applied yet. Throws when the
 * saved holdings can't be read, so no broker is listed as holding nothing.
 */
export async function connectionViews(userId: string): Promise<{ connections: BrokerConnectionView[]; needsMigration: boolean }> {
  const sources = enabledDataSources();
  const now = new Date();
  const [stored, saved, kiteApp, mcp] = await Promise.all([
    brokerConnections(userId).catch(() => null),
    savedHoldings(userId),
    sources.includes("kite") ? getKite(userId).catch(() => null) : null,
    sources.includes("kite-mcp") ? getMcp(userId).catch(() => null) : null,
  ]);
  const split = brokerSplit([...saved.funds, ...saved.stocks]);
  const held = (broker: BrokerId) => {
    const share = split.find((candidate) => candidate.broker === broker);
    return { holdings: share?.holdings ?? 0, value: share?.current ?? 0 };
  };
  const views: BrokerConnectionView[] = [];
  if (mcp) {
    const valid = mcpValid(mcp);
    views.push({ id: "zerodha-mcp", broker: "zerodha", via: "Kite quick connect", status: valid ? "connected" : "expired", detail: valid ? null : "Kite ends every session at 6 AM. Sign in again for today's numbers.", account: accountLabel(mcp.kiteUserId, mcp.kiteUserName), lastSyncedAt: mcp.lastSyncAt?.toISOString() ?? null, ...held("zerodha"), canSync: valid, canDisconnect: true });
  }
  if (kiteApp) {
    const valid = tokenValid(kiteApp);
    views.push({ id: "zerodha-app", broker: "zerodha", via: "Your Kite app", status: valid ? "connected" : "expired", detail: valid ? "Also gives your SIPs." : "Kite ends every session at 6 AM. Log in again in Kite settings.", account: accountLabel(kiteApp.kiteUserId, kiteApp.kiteUserName), lastSyncedAt: kiteApp.lastSyncAt?.toISOString() ?? null, ...held("zerodha"), canSync: valid, canDisconnect: true });
  }
  for (const connection of stored ?? []) {
    const label = brokerDefinition(connection.broker).label;
    if (connection.method === "upload") {
      views.push({ id: connection.id, broker: connection.broker, via: connection.broker === "cas" ? "CAS statement" : "CSV upload", status: "uploaded", detail: connection.broker === "cas" ? "Funds no connected broker holds, from your last statement." : null, account: null, lastSyncedAt: connection.lastSyncedAt, ...held(connection.broker), canSync: false, canDisconnect: true });
      continue;
    }
    const refreshable = Boolean(connection.refreshToken && connection.clientId);
    const status = tokenStatus({ hasToken: Boolean(connection.accessToken) || refreshable, expiresAt: refreshable ? null : connection.expiresAt, saved: connection.status }, now);
    const on = sourceOn(connection.broker);
    views.push({
      id: connection.id,
      broker: connection.broker,
      via: `${label} MCP`,
      status,
      detail: on ? (status === "expired" ? (connection.statusDetail ?? `Sign in to ${label} again.`) : connection.statusDetail) : `${label} is switched off on this server (MIRADHANA_DATA_SOURCES), so it isn't read.`,
      account: connection.accountId ? accountLabel(connection.accountId, connection.accountName) : connection.accountName,
      lastSyncedAt: connection.lastSyncedAt,
      ...held(connection.broker),
      canSync: on && status !== "expired",
      canDisconnect: true,
    });
  }
  const manual = held("manual");
  if (manual.holdings) views.push({ id: "manual", broker: "manual", via: "Your holdings (CSV or typed in)", status: "uploaded", detail: "Stays next to your brokers until you remove it.", account: null, lastSyncedAt: saved.takenAt, ...manual, canSync: false, canDisconnect: true });
  const realConnections = Boolean(mcp || kiteApp || (stored ?? []).length);
  if (!realConnections && sources.includes("demo") && saved.source === "demo") views.push(...demoConnections(split, saved.takenAt));
  return { connections: views, needsMigration: stored === null };
}
