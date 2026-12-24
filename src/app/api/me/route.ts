import { NextResponse } from "next/server";
import { dataSourcesFor, requireUser } from "@/lib/apiAuth";
import { dbConfigured } from "@/lib/db";
import { encryptionConfigured } from "@/lib/crypto";
import { accessMode, enabledModules, storageMode } from "@/lib/config";
import { bringsOwnDatabase } from "@/lib/personDatabase";
import { getKite, tokenValid } from "@/lib/kiteStore";
import { getMcp, mcpValid } from "@/lib/kiteMcpStore";

export const dynamic = "force-dynamic";

/** Who is signed in, which modules and data sources this install has switched on, and the state of their Kite connection. */
export async function GET(request: Request) {
  const user = await requireUser({ database: "optional" });
  if (user.error) return user.error;
  const dataSources = dataSourcesFor(user);
  const [kite, mcp] = await Promise.all([
    dataSources.includes("kite") && !user.needsDatabase ? getKite(user.email).catch(() => null) : null,
    dataSources.includes("kite-mcp") && !user.needsDatabase ? getMcp(user.email).catch(() => null) : null,
  ]);
  return NextResponse.json({
    email: user.email,
    name: user.name ?? null,
    owner: user.owner,
    modules: enabledModules(),
    dataSources,
    access: user.demo ? "demo" : accessMode() === "google" ? "google" : "open",
    storage: user.demo ? "memory" : storageMode(),
    ownDatabase: !user.demo && bringsOwnDatabase(user.email),
    needsDatabase: Boolean(user.needsDatabase),
    setup: { database: dbConfigured(), encryption: encryptionConfigured() },
    kite: {
      hasKeys: Boolean(kite),
      apiKey: kite ? `${kite.apiKey.slice(0, 4)}…${kite.apiKey.slice(-2)}` : null,
      connected: tokenValid(kite),
      kiteUserId: kite?.kiteUserId ?? null,
      kiteUserName: kite?.kiteUserName ?? null,
      expiresAt: kite?.expiresAt?.toISOString() ?? null,
      lastSyncAt: kite?.lastSyncAt?.toISOString() ?? null,
      redirectUrl: `${new URL(request.url).origin}/api/kite/callback`,
    },
    kiteMcp: {
      used: Boolean(mcp),
      connected: mcpValid(mcp),
      kiteUserId: mcp?.kiteUserId ?? null,
      kiteUserName: mcp?.kiteUserName ?? null,
      expiresAt: mcp?.expiresAt?.toISOString() ?? null,
      lastSyncAt: mcp?.lastSyncAt?.toISOString() ?? null,
    },
  });
}
