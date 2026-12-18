import { NextResponse, type NextRequest } from "next/server";
import { requireOwner } from "@/lib/apiAuth";
import { encryptionConfigured } from "@/lib/crypto";
import { databaseChecks } from "@/lib/setupDb";
import { environmentChecks, googleChecks, kiteChecks, summarize } from "@/lib/setupCheck";
import { accessMode, enabledDataSources } from "@/lib/config";

export const dynamic = "force-dynamic";

/**
 * GET /api/setup (owners only): what is plugged in and what is missing, each
 * with the fix. Environment variables are reported as present or missing,
 * never with their values.
 */
export async function GET(request: NextRequest) {
  const user = await requireOwner();
  if (user.error) return user.error;
  const origin = request.nextUrl.origin;
  const database = await databaseChecks();
  const sections = [
    { id: "environment", title: "Environment variables", checks: environmentChecks(process.env) },
    { id: "database", title: "Database", checks: [database.database] },
    { id: "migrations", title: "Migrations", checks: database.migrations },
    ...(accessMode() === "google" ? [{ id: "google", title: "Google sign-in", checks: googleChecks(process.env, origin) }] : []),
    ...(enabledDataSources().some((source) => source === "kite" || source === "kite-mcp") ? [{ id: "kite", title: "Kite", checks: kiteChecks(process.env, origin, encryptionConfigured()) }] : []),
  ];
  return NextResponse.json({ summary: summarize(sections.flatMap((section) => section.checks)), sections, ledgerFound: database.ledgerFound });
}
