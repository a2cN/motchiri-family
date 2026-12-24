// 更新前の版(買い物リストが1つだけ)が端末に残した写しと送信待ちを、タブのある形に読み替える。
// 最初のタブの id は世帯の id と同じ(DB の migration も同じ)なので、サーバーに聞かなくても、電波の無い所で開いても使える。
// 次に同期すると、写しはサーバーの行に置き換わる(migration がすべての行の更新時刻を進めている)。
import { cmpTs } from "@/lib/timestamp";
import { DEFAULT_TAB_NAME, EPOCH, type OutboxOp, type ShoppingListEntry, type ShoppingTab } from "./types";

type Loose = Record<string, unknown>;
export type SavedRaw = { list: Loose[]; tabs: ShoppingTab[]; memo: string | null; outbox: Loose[]; cursor: string | null; householdId: string };

export function upgradeSaved(raw: SavedRaw): { list: ShoppingListEntry[]; tabs: ShoppingTab[]; outbox: OutboxOp[] } {
  const { householdId } = raw;
  const olds = raw.list.filter((r) => r.tabId === undefined).sort((a, b) => cmpTs(String(a.createdAt), String(b.createdAt)) || (String(a.id) < String(b.id) ? -1 : 1));
  const order = new Map(olds.map((r, i) => [r.id, i + 1]));
  const list = raw.list.map((r) => {
    if (r.tabId !== undefined) return r as ShoppingListEntry;
    const { isDismissed, ...rest } = r;
    return {
      ...rest, tabId: householdId, quantity: 1, sortOrder: order.get(r.id) ?? 1, deletedAt: (r.deletedAt as string | null) ?? (isDismissed ? String(r.updatedAt) : null),
    } as ShoppingListEntry;
  });
  let next = list.reduce((m, e) => Math.max(m, e.sortOrder), 0);
  const outbox = raw.outbox.map((o): OutboxOp => {
    if (o.kind === "insert_manual") {
      return { seq: o.seq as number, kind: "insert_entry", id: String(o.id), tabId: householdId, name: String(o.name), itemId: null, source: "manual", sortOrder: ++next, at: String(o.at) };
    }
    if (o.kind === "set_memo" && o.tabId === undefined) return { ...o, tabId: householdId } as OutboxOp;
    if (o.kind === "patch_entry" && (o.patch as Loose).isDismissed !== undefined) {
      const { isDismissed, ...patch } = o.patch as Loose;
      return { ...o, patch: { ...patch, deleted: isDismissed } } as OutboxOp;
    }
    return o as OutboxOp;
  });
  // 1度は同期しているのにタブの写しが無く、更新前の版のデータ(メモの写しか、タブの無い行)がある = 更新前の版の写し。どちらも無ければ、リストが1つも無い世帯
  const tabs: ShoppingTab[] =
    raw.tabs.length > 0 || raw.cursor === null || (raw.memo === null && olds.length === 0)
      ? raw.tabs
      : [{ id: householdId, householdId, createdAt: EPOCH, updatedAt: EPOCH, name: DEFAULT_TAB_NAME, memo: raw.memo ?? "", deletedAt: null }];
  return { list, tabs, outbox };
}
