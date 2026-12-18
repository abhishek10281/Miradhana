import { NextResponse, type NextRequest } from "next/server";
import { randomUUID } from "node:crypto";
import { dbConfigured } from "@/lib/db";
import { requireUser } from "@/lib/apiAuth";
import { isBudgetCategory, isMonth, monthKey } from "@/lib/budget";
import { addItem, deleteItem, loadItems, setItemAmount, updateItem } from "@/lib/budgetDb";

export const dynamic = "force-dynamic";

const failed = (error: unknown) => NextResponse.json({ error: error instanceof Error ? error.message : "failed" }, { status: 502 });
const cleanName = (value: unknown) => (typeof value === "string" && value.trim() ? value.trim().slice(0, 80) : null);
const cleanDueDay = (value: unknown) => (value == null || value === "" ? null : Number.isInteger(Number(value)) && Number(value) >= 1 && Number(value) <= 31 ? Number(value) : undefined);
const cleanAmount = (value: unknown) => (typeof value === "number" && Number.isFinite(value) && value >= 0 && value < 1e9 ? Math.round(value * 100) / 100 : undefined);
const cleanPayee = (value: unknown) => (typeof value === "string" ? value.trim().slice(0, 200) || null : null);

/**
 * POST /api/budget/items {name, amount, dueDay?, category, payee?, parentId?, fromMonth?, isGroup?}:
 * adds a recurring item from a month onward (default: this month), or with
 * `isGroup: true` a group heading (Home, Family) that items go under.
 */
export async function POST(request: NextRequest) {
  const user = await requireUser();
  if (user.error) return user.error;
  if (!dbConfigured()) return NextResponse.json({ configured: false }, { status: 503 });
  const body = await request.json().catch(() => null);
  const name = cleanName(body?.name);
  const amount = cleanAmount(body?.amount ?? 0);
  const dueDay = cleanDueDay(body?.dueDay);
  const fromMonth = body?.fromMonth ?? monthKey(new Date());
  const isGroup = body?.isGroup === true;
  const category = isGroup && body?.category === undefined ? "Bills" : body?.category;
  if (!name || amount === undefined || dueDay === undefined || !isBudgetCategory(category) || !isMonth(fromMonth)) {
    return NextResponse.json({ error: "Send a name, an amount of 0 or more, a category, and a due day from 1 to 31 if any." }, { status: 400 });
  }
  try {
    const items = await loadItems(user.email, fromMonth);
    const parentId = !isGroup && typeof body?.parentId === "string" && items.some((item) => item.id === body.parentId && !item.parentId) ? body.parentId : null;
    const id = randomUUID().slice(0, 12);
    await addItem(user.email, { id, name, parentId, isGroup, category, dueDay: isGroup ? null : dueDay, payee: isGroup ? null : cleanPayee(body?.payee), startsMonth: fromMonth, stopsMonth: null }, isGroup ? 0 : amount);
    return NextResponse.json({ id }, { status: 201 });
  } catch (error) {
    return failed(error);
  }
}

/**
 * PATCH /api/budget/items {id, name?, category?, dueDay?, payee?, amount?, fromMonth?, stopsMonth?, parentId?}:
 * edits an item. `amount` applies from `fromMonth` (default this month) onward;
 * `stopsMonth` is the last month it runs (null starts it again); `parentId`
 * moves it under another group (null: on its own).
 */
export async function PATCH(request: NextRequest) {
  const user = await requireUser();
  if (user.error) return user.error;
  if (!dbConfigured()) return NextResponse.json({ configured: false }, { status: 503 });
  const body = await request.json().catch(() => null);
  if (typeof body?.id !== "string") return NextResponse.json({ error: "Send the item's id." }, { status: 400 });
  try {
    const items = await loadItems(user.email, monthKey(new Date()));
    const item = items.find((candidate) => candidate.id === body.id);
    if (!item) return NextResponse.json({ error: "No item with that id." }, { status: 404 });
    const patch: Parameters<typeof updateItem>[2] = {};
    if ("name" in body) {
      const name = cleanName(body.name);
      if (!name) return NextResponse.json({ error: "The name can't be empty." }, { status: 400 });
      patch.name = name;
    }
    if ("category" in body) {
      if (!isBudgetCategory(body.category)) return NextResponse.json({ error: "Unknown category." }, { status: 400 });
      patch.category = body.category;
    }
    if ("dueDay" in body) {
      const dueDay = cleanDueDay(body.dueDay);
      if (dueDay === undefined) return NextResponse.json({ error: "The due day must be 1 to 31." }, { status: 400 });
      patch.due_day = dueDay;
    }
    if ("payee" in body) patch.payee = cleanPayee(body.payee);
    if ("parentId" in body) {
      const isGroupItself = item.isGroup || items.some((child) => child.parentId === item.id);
      const target = body.parentId === null ? null : items.find((candidate) => candidate.id === body.parentId && !candidate.parentId && candidate.id !== item.id);
      if (target === undefined || (target && isGroupItself)) return NextResponse.json({ error: "parentId must be a top-level group (and a group can't go under another), or null." }, { status: 400 });
      patch.parent_id = target ? target.id : null;
    }
    if ("stopsMonth" in body) {
      if (body.stopsMonth !== null && !isMonth(body.stopsMonth)) return NextResponse.json({ error: "stopsMonth must look like 2026-12, or null." }, { status: 400 });
      patch.stops_month = body.stopsMonth;
    }
    await updateItem(user.email, item.id, patch);
    if ("amount" in body) {
      const amount = cleanAmount(body.amount);
      const fromMonth = body.fromMonth ?? monthKey(new Date());
      if (amount === undefined || !isMonth(fromMonth)) return NextResponse.json({ error: "Send an amount of 0 or more and a fromMonth like 2026-12." }, { status: 400 });
      await setItemAmount(user.email, item.id, fromMonth, amount, item.amounts);
    }
    return NextResponse.json({ ok: true });
  } catch (error) {
    return failed(error);
  }
}

/** DELETE /api/budget/items?id=…: removes an item and its sub-items for good (to keep its history, stop it instead). */
export async function DELETE(request: NextRequest) {
  const user = await requireUser();
  if (user.error) return user.error;
  if (!dbConfigured()) return NextResponse.json({ configured: false }, { status: 503 });
  const id = request.nextUrl.searchParams.get("id");
  if (!id) return NextResponse.json({ error: "Send ?id=" }, { status: 400 });
  try {
    await deleteItem(user.email, id);
    return NextResponse.json({ ok: true });
  } catch (error) {
    return failed(error);
  }
}
