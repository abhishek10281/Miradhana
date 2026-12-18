import { NextResponse, type NextRequest } from "next/server";
import { dbConfigured } from "@/lib/db";
import { requireUser } from "@/lib/apiAuth";
import { fyOf } from "@/lib/insights";
import { dataRange, loadYear } from "@/lib/mfOrdersDb";
import { fyOfDate, sipYear } from "@/lib/sipHistory";

export const dynamic = "force-dynamic";

/**
 * GET /api/finance/sip-history?fy=2026-27: money put in per fund per month for
 * one financial year, from imported tradebooks and captured Kite orders, with
 * Miradhana's money-in log filling months that have no orders.
 */
export async function GET(request: NextRequest) {
  const user = await requireUser();
  if (user.error) return user.error;
  if (!dbConfigured()) return NextResponse.json({ configured: false }, { status: 503 });
  const fy = request.nextUrl.searchParams.get("fy") ?? fyOf();
  if (!/^\d{4}-\d{2}$/.test(fy)) return NextResponse.json({ error: "fy must look like 2026-27" }, { status: 400 });
  try {
    const [{ orders, log }, range] = await Promise.all([loadYear(user.email, fy), dataRange(user.email)]);
    const first = [range.firstOrder, range.trackingSince?.slice(0, 10)].filter(Boolean).sort()[0] as string | undefined;
    const years: string[] = [];
    if (first) for (let year = Number(fyOfDate(first).slice(0, 4)); year <= Number(fyOf().slice(0, 4)); year++) years.push(`${year}-${String((year + 1) % 100).padStart(2, "0")}`);
    return NextResponse.json({ configured: true, ...sipYear(fy, orders, log), years: years.reverse(), coverage: range });
  } catch (error) {
    const message = error instanceof Error ? error.message : "failed";
    return NextResponse.json({ configured: true, error: /mf_orders/.test(message) ? "Run migration 0003_mf_orders.sql first." : message }, { status: 502 });
  }
}
