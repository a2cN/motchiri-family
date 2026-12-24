// 単体テスト用の、記憶の中のサーバー(画面のコードからは使わない)
import type { NewEntryRow, ShoppingApi } from "@/lib/supabase/shopping";
import type { StockFailure, StockResult } from "@/lib/supabase/stock";
import { applyPatch } from "./outbox";
import { DEFAULT_TAB_NAME, type EntryPatch, type ShoppingListEntry, type ShoppingTab, type TabPatch } from "./types";

/** 世帯の id。最初のタブの id も同じ */
export const H1 = "h1";

export class FakeShoppingServer implements ShoppingApi {
  rows = new Map<string, ShoppingListEntry>();
  tabs = new Map<string, ShoppingTab>([
    [H1, { id: H1, householdId: H1, createdAt: "2026-11-14T00:00:00.000000+00:00", updatedAt: "2026-11-14T00:00:00.000000+00:00", name: DEFAULT_TAB_NAME, memo: "", deletedAt: null }],
  ]);
  clock = 100;
  failures: StockFailure[] = [];
  calls: string[] = [];
  fetchSince: Array<string | null> = [];
  /** サーバーの時計の秒までの部分(端末の時計とずらして試すために変えられる) */
  base = "2026-11-14T00:00:00";
  stamp() {
    return `${this.base}.${String(++this.clock).padStart(6, "0")}+00:00`;
  }
  private fail<T>(): StockResult<T> | null {
    const reason = this.failures.shift();
    return reason ? { ok: false, reason } : null;
  }
  private since<T extends { deletedAt: string | null; updatedAt: string }>(rows: Map<string, T>, since: string | null): T[] {
    return [...rows.values()].filter((r) => (since === null ? r.deletedAt === null : r.updatedAt >= since));
  }
  private patched<T extends { deletedAt: string | null }>(cur: T, patch: { deleted?: boolean }): T {
    return { ...applyPatch(cur, patch as never, cur.deletedAt ?? this.stamp()), updatedAt: this.stamp() };
  }
  add(id: string, over: Partial<ShoppingListEntry> = {}): ShoppingListEntry {
    const r: ShoppingListEntry = {
      id, householdId: H1, tabId: H1, createdAt: this.stamp(), updatedAt: this.stamp(), itemId: null, name: id, source: "manual",
      isChecked: false, quantity: 1, sortOrder: this.rows.size + 1, prevStockLevel: null, deletedAt: null, ...over,
    };
    this.rows.set(id, r);
    return r;
  }
  async fetchList(_h: string, since: string | null): Promise<StockResult<ShoppingListEntry[]>> {
    this.calls.push("fetchList");
    this.fetchSince.push(since);
    return this.fail<ShoppingListEntry[]>() ?? { ok: true, value: this.since(this.rows, since) };
  }
  async fetchTabs(_h: string, since: string | null): Promise<StockResult<ShoppingTab[]>> {
    return { ok: true, value: this.since(this.tabs, since) };
  }
  async insertEntry(row: NewEntryRow): Promise<StockResult<"inserted" | "duplicate">> {
    this.calls.push(`insertEntry:${row.id}`);
    const f = this.fail<"inserted">();
    if (f) return f;
    if (this.rows.has(row.id)) return { ok: true, value: "inserted" };
    if (row.itemId !== null && [...this.rows.values()].some((r) => r.deletedAt === null && r.tabId === row.tabId && r.itemId === row.itemId)) return { ok: true, value: "duplicate" };
    this.add(row.id, row);
    return { ok: true, value: "inserted" };
  }
  async patchEntry(id: string, patch: EntryPatch): Promise<StockResult<ShoppingListEntry>> {
    this.calls.push(`patchEntry:${id}:${JSON.stringify(patch)}`);
    const f = this.fail<ShoppingListEntry>();
    if (f) return f;
    const cur = this.rows.get(id);
    if (!cur) return { ok: false, reason: "not_found" };
    const next = this.patched(cur, patch);
    this.rows.set(id, next);
    return { ok: true, value: next };
  }
  async insertTab(row: { id: string; name: string }): Promise<StockResult<null>> {
    this.calls.push(`insertTab:${row.id}`);
    const f = this.fail<null>();
    if (f) return f;
    if (!this.tabs.has(row.id)) this.tabs.set(row.id, { id: row.id, householdId: H1, createdAt: this.stamp(), updatedAt: this.stamp(), name: row.name, memo: "", deletedAt: null });
    return { ok: true, value: null };
  }
  async patchTab(id: string, patch: TabPatch): Promise<StockResult<ShoppingTab>> {
    this.calls.push(patch.memo !== undefined ? `setMemo:${patch.memo}` : `patchTab:${id}:${JSON.stringify(patch)}`);
    const f = this.fail<ShoppingTab>();
    if (f) return f;
    const cur = this.tabs.get(id);
    if (!cur) return { ok: false, reason: "not_found" };
    const next = this.patched(cur, patch);
    this.tabs.set(id, next);
    return { ok: true, value: next };
  }
  async finishCheckIn(ids: string[]): Promise<StockResult<null>> {
    this.calls.push(`finishCheckIn:${ids.join(",")}`);
    const f = this.fail<null>();
    if (f) return f;
    for (const id of ids) {
      const r = this.rows.get(id);
      if (r) this.rows.set(id, this.patched(r, { deleted: true }));
    }
    return { ok: true, value: null };
  }
  async restoreEntries(rows: Array<{ id: string; itemId: string | null }>): Promise<StockResult<null>> {
    this.calls.push(`restoreEntries:${rows.map((r) => r.id).join(",")}`);
    for (const r of rows) {
      const cur = this.rows.get(r.id);
      if (cur) this.rows.set(r.id, { ...cur, deletedAt: null, itemId: r.itemId ?? cur.itemId, updatedAt: this.stamp() });
    }
    return { ok: true, value: null };
  }
}
