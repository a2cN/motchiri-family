// 画面に出す行・タブの並べ方、手入力の候補、「いつもの・減ったものを追加」の中身(30_architecture.md Interfaces §6、45 の決定 4)。
import { normalizeForSearch } from "@/modules/stock/supply";
import { cmpTs } from "@/lib/timestamp";
import type { ItemName, ShoppingListEntry, ShoppingTab } from "./types";

const compare = (localIds: ReadonlySet<string>) => (a: { id: string; createdAt: string }, b: { id: string; createdAt: string }) => {
  // 端末だけにある行(まだサーバーの写しに届いていない。localIds)は最後。端末の時計とサーバーの時計を比べない(同期で写しが届いた瞬間に行が飛ばないように)
  const local = (localIds.has(a.id) ? 1 : 0) - (localIds.has(b.id) ? 1 : 0);
  return local || cmpTs(a.createdAt, b.createdAt) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
};

/** タブに出す行: 削除の印を除き、並びの値の順(チェックしても動かない。OD-stock-uiux-17 A)。同じ値なら作った順 */
export function listView(entries: readonly ShoppingListEntry[], tabId: string | null, localIds: ReadonlySet<string> = new Set()): ShoppingListEntry[] {
  const tie = compare(localIds);
  return entries.filter((e) => e.deletedAt === null && e.tabId === tabId).sort((a, b) => a.sortOrder - b.sortOrder || tie(a, b));
}
/** 出すタブ: 削除の印を除き、作った順 */
export const tabView = (tabs: readonly ShoppingTab[], localIds: ReadonlySet<string> = new Set()): ShoppingTab[] =>
  tabs.filter((t) => t.deletedAt === null).sort(compare(localIds));

const AUTO_ORDER = { out: 0, low: 1, regular: 2 } as const;
/** 「いつもの・減ったものを追加」で足す品物: 切れた・減った・いつもの の順。タブにもうある品物(同じ名前の手入力を含む)は除く */
export function autoItems(items: readonly ItemName[], entries: readonly ShoppingListEntry[]): Array<ItemName & { autoSource: keyof typeof AUTO_ORDER }> {
  const ids = new Set(entries.map((e) => e.itemId));
  const names = new Set(entries.map((e) => e.name));
  return items
    .filter((i): i is ItemName & { autoSource: keyof typeof AUTO_ORDER } => !!i.autoSource && !ids.has(i.id) && !names.has(i.name))
    .sort((a, b) => AUTO_ORDER[a.autoSource] - AUTO_ORDER[b.autoSource]);
}

export const checkedEntries = (entries: readonly ShoppingListEntry[]): ShoppingListEntry[] => entries.filter((e) => e.isChecked);

/** 手入力の候補(品物の名前の部分一致。全角半角・大文字小文字をそろえる)。多くて max 件 */
export function candidatesFor(query: string, items: readonly ItemName[], max = 4): ItemName[] {
  const q = normalizeForSearch(query.trim());
  if (q === "") return [];
  return items.filter((i) => normalizeForSearch(i.name).includes(q)).slice(0, max);
}
