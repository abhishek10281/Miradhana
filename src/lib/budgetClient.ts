/**
 * Browser helper for the budget API: sends JSON and returns the answer with
 * a readable error message when the request fails.
 */
export async function budgetRequest(path: string, method: "POST" | "PUT" | "PATCH" | "DELETE", body?: unknown): Promise<{ ok: boolean; error: string | null; data: Record<string, unknown> }> {
  const response = await fetch(path, { method, headers: body === undefined ? undefined : { "content-type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) }).catch(() => null);
  const data: Record<string, unknown> = response ? await response.json().catch(() => ({})) : {};
  if (!response?.ok) return { ok: false, error: typeof data.error === "string" ? data.error : "Couldn't save. Check your connection and try again.", data };
  return { ok: true, error: null, data };
}
