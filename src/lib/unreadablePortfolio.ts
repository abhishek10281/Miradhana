import "server-only";
import { NextResponse } from "next/server";
import { PortfolioUnreadable } from "@/lib/portfolioDb";

/** Runs a route's work and answers 503 with a plain sentence when the saved portfolio couldn't be read. Other errors go on. */
export async function orUnreadable(work: () => Promise<NextResponse>): Promise<NextResponse> {
  try {
    return await work();
  } catch (error) {
    if (error instanceof PortfolioUnreadable) return NextResponse.json({ error: error.message }, { status: 503 });
    throw error;
  }
}
