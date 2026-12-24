// 画面に出す行・タブの並べ方、手入力の候補、「いつもの・減ったものを追加」の中身(30_architecture.md Interfaces §6、45 の決定 4)。
import { cmpTs } from "@/lib/timestamp";
import { OTHER_GROUP, SUPPLY_GROUP, type GenreGroup } from "@/modules/stock/masters";
import { normalizeForSearch } from "@/modules/stock/supply";
import type { ItemName, ShoppingListEntry, ShoppingSection, ShoppingTab } from "./types";

const compare = (localIds: ReadonlySet<string>) => (a: { id: string; createdAt: string }, b: { id: string; createdAt: string }) => {
  // 端末だけにある行(まだサーバーの写しに届いていない。localIds)は最後。端末の時計とサーバーの時計を比べない(同期で写しが届いた瞬間に行が飛ばないように)
  const local = (localIds.has(a.id) ? 1 : 0) - (localIds.has(b.id) ? 1 : 0);
  return local || cmpTs(a.createdAt, b.createdAt) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
};

/** タブに出す行: 削除の印を除き、並びの値の順。同じ値なら作った順 */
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

export const CHECKED_KEY = "checked";
const CHECKED_NAME = "チェック済み";
/** 行の品物: 品物の id、無ければ同じ名前 */
export const itemOf = (entry: ShoppingListEntry, items: readonly ItemName[]): ItemName | undefined =>
  (entry.itemId ? items.find((i) => i.id === entry.itemId) : undefined) ?? items.find((i) => i.name === entry.name);

/** 行のまとまり(OD-stock-route-01・04): 日用品は1つ、食材はジャンル、知らない品物・ジャンルの無い品物は「その他」 */
export function groupKeyOf(entry: ShoppingListEntry, items: readonly ItemName[], groups: readonly GenreGroup[]): string {
  const item = itemOf(entry, items);
  if (item?.itemKind === "supply") return SUPPLY_GROUP.key;
  return (item?.genreId && groups.find((g) => g.id === item.genreId)?.key) || OTHER_GROUP.key;
}

/** ジャンルの順に分ける。中の並びは entries の順のまま。チェックした行は一番下 */
export function sectionsOf(entries: readonly ShoppingListEntry[], items: readonly ItemName[], groups: readonly GenreGroup[]): ShoppingSection[] {
  const known = groups.length > 0 ? groups : [SUPPLY_GROUP, OTHER_GROUP]; // 倉庫をまだ読み込んでいない端末
  const rows = new Map<string, ShoppingListEntry[]>();
  for (const e of entries) {
    const key = e.isChecked ? CHECKED_KEY : groupKeyOf(e, items, known);
    rows.set(key, [...(rows.get(key) ?? []), e]);
  }
  return [...known, { key: CHECKED_KEY, name: CHECKED_NAME }].flatMap(({ key, name }) => {
    const own = rows.get(key);
    return own ? [{ key, name, entries: own }] : [];
  });
}
