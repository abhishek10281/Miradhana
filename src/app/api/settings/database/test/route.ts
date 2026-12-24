import { NextResponse, type NextRequest } from "next/server";
import { testDatabase } from "@/lib/databaseSettings";
import { DatabaseProblem } from "@/lib/databaseUrl";
import { readConnection } from "@/lib/settingsRequest";

export const dynamic = "force-dynamic";

/** POST /api/settings/database/test (owners only): signs in with `{ url, certificate? }` and says what is there. Saves and changes nothing. */
export async function POST(request: NextRequest) {
  const asked = await readConnection(request);
  if (asked.refused) return asked.refused;
  try {
    return NextResponse.json({ report: await testDatabase(asked.settings) });
  } catch (error) {
    return NextResponse.json({ error: error instanceof DatabaseProblem ? error.message : "Couldn't connect to the database." }, { status: 422 });
  }
}
