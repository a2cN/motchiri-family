import type { Database } from "./database.types";
import { getSupabase } from "./client";
import type { StockFailure, StockResult } from "./stock";
import type { EntryPatch, ShoppingListEntry, ShoppingSource, ShoppingTab, TabPatch } from "@/modules/shopping/types";
import type { StockLevel } from "@/modules/stock/types";

// 買い物リストとメモの読み書き(supabase-js を呼ぶ。30_architecture.md Interfaces §4)。
// 書き込みは「その値にする」形だけ(冪等)。削除の印の時刻はサーバーの trigger が決める(端末が送った値は保存されない)。

type Tables = Database["public"]["Tables"];
type ListRow = Tables["shopping_list"]["Row"];
type TabRow = Tables["shopping_tab"]["Row"];
export type NewEntryRow = Pick<ShoppingListEntry, "id" | "householdId" | "tabId" | "itemId" | "name" | "source" | "sortOrder">;

export interface ShoppingApi {
  /** since が null なら全部(削除の印の付いた行を除く)。since があれば updated_at >= since の行(削除の印の付いた行を含む) */
  fetchList(householdId: string, since: string | null, signal: AbortSignal): Promise<StockResult<ShoppingListEntry[]>>;
  /** タブ。since の意味は fetchList と同じ */
  fetchTabs(householdId: string, since: string | null, signal: AbortSignal): Promise<StockResult<ShoppingTab[]>>;
  /** 新しい行。同じ id が既にあれば何もしない(冪等)。同じタブに同じ品物の行がもうあれば、入れずに duplicate */
  insertEntry(row: NewEntryRow, signal: AbortSignal): Promise<StockResult<"inserted" | "duplicate">>;
  /** 新しいタブ。同じ id が既にあれば何もしない(冪等) */
  insertTab(row: { id: string; householdId: string; name: string }, signal: AbortSignal): Promise<StockResult<null>>;
  /** タブの列を、その値にする(メモも)。冪等。0 行は not_found */
  patchTab(id: string, patch: TabPatch, signal: AbortSignal): Promise<StockResult<ShoppingTab>>;
  /** id の行の列を、その値にする。冪等。0 行は not_found */
  patchEntry(id: string, patch: EntryPatch, signal: AbortSignal): Promise<StockResult<ShoppingListEntry>>;
  /** 在庫登録の確定(オンラインだけ。行列を通さない)。ids の行に削除の印 */
  finishCheckIn(ids: string[], signal: AbortSignal): Promise<StockResult<null>>;
  /** 品物の削除の「元に戻す」: 行の削除の印を外し、自動の行は item_id を戻す */
  restoreEntries(rows: Array<{ id: string; itemId: string | null }>, signal: AbortSignal): Promise<StockResult<null>>;
}

export const toEntry = (r: ListRow): ShoppingListEntry => ({
  id: r.id,
  householdId: r.household_id,
  tabId: r.tab_id,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
  itemId: r.item_id,
  name: r.name,
  source: r.source as ShoppingSource,
  isChecked: r.is_checked,
  quantity: r.quantity,
  sortOrder: r.sort_order,
  prevStockLevel: r.prev_stock_level as StockLevel | null,
  deletedAt: r.deleted_at,
});
export const toTab = (r: TabRow): ShoppingTab => ({
  id: r.id, householdId: r.household_id, createdAt: r.created_at, updatedAt: r.updated_at, name: r.name, memo: r.memo, deletedAt: r.deleted_at,
});

type ErrorLike = { code?: string; message?: string } | null;

function classify(error: ErrorLike): StockFailure {
  if (!error) return "unknown";
  if (error.code === "42501") return "forbidden";
  if (error.code === "23503" || error.code === "23514" || error.code === "23505") return "conflict";
  if (!error.code && /fetch|network|load failed|abort|timed? ?out/i.test(error.message ?? "")) return "network";
  return "unknown";
}
function classifyThrown(e: unknown): StockFailure {
  if (e instanceof Error && e.name === "TimeoutError") return "timeout";
  if (e instanceof TypeError) return "network";
  return "unknown";
}
async function guarded<T>(run: () => Promise<StockResult<T>>): Promise<StockResult<T>> {
  try {
    return await run();
  } catch (e) {
    return { ok: false, reason: classifyThrown(e) };
  }
}

export function fetchList(householdId: string, since: string | null, signal: AbortSignal): Promise<StockResult<ShoppingListEntry[]>> {
  return guarded(async () => {
    let q = getSupabase().from("shopping_list").select("*").eq("household_id", householdId);
    q = since === null ? q.is("deleted_at", null) : q.gte("updated_at", since);
    const { data, error } = await q.abortSignal(signal);
    return error ? { ok: false, reason: classify(error) } : { ok: true, value: (data ?? []).map(toEntry) };
  });
}

export function fetchTabs(householdId: string, since: string | null, signal: AbortSignal): Promise<StockResult<ShoppingTab[]>> {
  return guarded(async () => {
    let q = getSupabase().from("shopping_tab").select("*").eq("household_id", householdId);
    q = since === null ? q.is("deleted_at", null) : q.gte("updated_at", since);
    const { data, error } = await q.abortSignal(signal);
    return error ? { ok: false, reason: classify(error) } : { ok: true, value: (data ?? []).map(toTab) };
  });
}

export function insertEntry(row: NewEntryRow, signal: AbortSignal): Promise<StockResult<"inserted" | "duplicate">> {
  return guarded(async () => {
    const { error } = await getSupabase()
      .from("shopping_list")
      .upsert(
        { id: row.id, household_id: row.householdId, tab_id: row.tabId, item_id: row.itemId, name: row.name, source: row.source, sort_order: row.sortOrder },
        { onConflict: "id", ignoreDuplicates: true },
      )
      .abortSignal(signal);
    if (error?.code === "23505") return { ok: true, value: "duplicate" };
    return error ? { ok: false, reason: classify(error) } : { ok: true, value: "inserted" };
  });
}

export function insertTab(row: { id: string; householdId: string; name: string }, signal: AbortSignal): Promise<StockResult<null>> {
  return guarded(async () => {
    const { error } = await getSupabase()
      .from("shopping_tab")
      .upsert({ id: row.id, household_id: row.householdId, name: row.name }, { onConflict: "id", ignoreDuplicates: true })
      .abortSignal(signal);
    return error ? { ok: false, reason: classify(error) } : { ok: true, value: null };
  });
}

export function patchTab(id: string, patch: TabPatch, signal: AbortSignal): Promise<StockResult<ShoppingTab>> {
  return guarded(async () => {
    const columns: Tables["shopping_tab"]["Update"] = {};
    if (patch.name !== undefined) columns.name = patch.name;
    if (patch.memo !== undefined) columns.memo = patch.memo;
    if (patch.deleted !== undefined) columns.deleted_at = patch.deleted ? new Date().toISOString() : null;
    const { data, error } = await getSupabase().from("shopping_tab").update(columns).eq("id", id).select().abortSignal(signal);
    if (error) return { ok: false, reason: classify(error) };
    return data && data.length > 0 ? { ok: true, value: toTab(data[0]) } : { ok: false, reason: "not_found" };
  });
}

export function patchEntry(id: string, patch: EntryPatch, signal: AbortSignal): Promise<StockResult<ShoppingListEntry>> {
  return guarded(async () => {
    const columns: Tables["shopping_list"]["Update"] = {};
    if (patch.isChecked !== undefined) columns.is_checked = patch.isChecked;
    if (patch.quantity !== undefined) columns.quantity = patch.quantity;
    if (patch.sortOrder !== undefined) columns.sort_order = patch.sortOrder;
    // 時刻は trigger が now() にする。端末の時刻は「印を付ける」意味だけ(型のコメント)
    if (patch.deleted !== undefined) columns.deleted_at = patch.deleted ? new Date().toISOString() : null;
    const { data, error } = await getSupabase().from("shopping_list").update(columns).eq("id", id).select().abortSignal(signal);
    if (error) return { ok: false, reason: classify(error) };
    return data && data.length > 0 ? { ok: true, value: toEntry(data[0]) } : { ok: false, reason: "not_found" };
  });
}

export function finishCheckIn(ids: string[], signal: AbortSignal): Promise<StockResult<null>> {
  return guarded(async () => {
    if (ids.length === 0) return { ok: true, value: null };
    const { error } = await getSupabase().from("shopping_list").update({ deleted_at: new Date().toISOString() }).in("id", ids).is("deleted_at", null).abortSignal(signal);
    return error ? { ok: false, reason: classify(error) } : { ok: true, value: null };
  });
}

export function restoreEntries(rows: Array<{ id: string; itemId: string | null }>, signal: AbortSignal): Promise<StockResult<null>> {
  return guarded(async () => {
    const db = getSupabase();
    for (const r of rows) {
      const columns: Tables["shopping_list"]["Update"] = r.itemId ? { deleted_at: null, item_id: r.itemId } : { deleted_at: null };
      const { error } = await db.from("shopping_list").update(columns).eq("id", r.id).abortSignal(signal);
      if (error) return { ok: false, reason: classify(error) };
    }
    return { ok: true, value: null };
  });
}
