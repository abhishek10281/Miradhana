import { NextResponse, type NextRequest } from "next/server";
import { requireOwner } from "@/lib/apiAuth";
import { recordAudit } from "@/lib/auditDb";
import { encryptAgain, encryptionView } from "@/lib/secretsStore";
import { ownerChange } from "@/lib/settingsRequest";

export const dynamic = "force-dynamic";

const unavailable = () => NextResponse.json({ error: "Couldn't read the saved secrets. Check the database connection." }, { status: 502 });

/** GET /api/settings/encryption (owners only): where the encryption key comes from and how many saved secrets use it, an older one, or can't be opened. */
export async function GET() {
  const user = await requireOwner();
  if (user.error) return user.error;
  try {
    return NextResponse.json(await encryptionView());
  } catch {
    return unavailable();
  }
}

/** POST /api/settings/encryption (owners only): encrypts everything that uses an older key or format again, with the current key. */
export async function POST(request: NextRequest) {
  const owner = await ownerChange(request);
  if (owner.refused) return owner.refused;
  try {
    const count = await encryptAgain();
    if (count) await recordAudit(owner.email, "secrets_encrypted_again", { detail: { count } });
    return NextResponse.json({ encrypted: count, ...(await encryptionView()) });
  } catch {
    return unavailable();
  }
}
