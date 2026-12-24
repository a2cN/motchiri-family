// 送信待ち行列の純粋な関数(30_architecture.md Interfaces §6 の 2・3・8、L-11・L-12・L-20)。
// 画面の値 = applyOps(写し, 行列)。合流(coalesce)は「同じ宛先の送っていない op をまとめる」だけで、送信中の op には触れない。
import type { NewOutboxOp, OutboxOp, ShoppingListEntry, ShoppingTab } from "./types";

type State = { list: ShoppingListEntry[]; tabs: ShoppingTab[] };

/** 写しに行列を順に当てた画面の値 */
export function applyOps(list: readonly ShoppingListEntry[], tabs: readonly ShoppingTab[], ops: readonly OutboxOp[], householdId: string): State {
  const rows = new Map(list.map((e) => [e.id, e]));
  const outTabs = new Map(tabs.map((t) => [t.id, t]));
  for (const op of ops) {
    if (op.kind === "insert_entry") {
      if (!rows.has(op.id)) {
        rows.set(op.id, {
          id: op.id, householdId, tabId: op.tabId, createdAt: op.at, updatedAt: op.at, itemId: op.itemId, name: op.name, source: op.source,
          isChecked: false, quantity: 1, sortOrder: op.sortOrder, prevStockLevel: null, deletedAt: null,
        });
      }
    } else if (op.kind === "patch_entry") {
      const cur = rows.get(op.id);
      if (cur) rows.set(op.id, applyPatch(cur, op.patch, op.at));
    } else if (op.kind === "insert_tab") {
      if (!outTabs.has(op.id)) outTabs.set(op.id, { id: op.id, householdId, createdAt: op.at, updatedAt: op.at, name: op.name, memo: "", deletedAt: null });
    } else if (op.kind === "patch_tab") {
      const cur = outTabs.get(op.id);
      if (cur) outTabs.set(op.id, applyPatch(cur, op.patch, op.at));
    } else {
      const cur = outTabs.get(op.tabId);
      if (cur) outTabs.set(op.tabId, { ...cur, memo: op.body });
    }
  }
  return { list: [...rows.values()], tabs: [...outTabs.values()] };
}

/** 行・タブの列を、その値にする。deleted は削除の印に直す */
export function applyPatch<T extends { deletedAt: string | null }>(row: T, patch: Partial<Omit<T, "deletedAt">> & { deleted?: boolean }, at: string): T {
  const { deleted, ...columns } = patch;
  return { ...row, ...columns, ...(deleted !== undefined ? { deletedAt: deleted ? at : null } : {}) } as T;
}

export type EnqueuePlan = { add: NewOutboxOp | null; put: OutboxOp[]; remove: number[] };

/**
 * 新しい op を行列に足すときの合流(L-12)。locked は送信中の op の seq(触れない)。
 * - set_memo: 同じタブの送っていない set_memo は最後の1つだけ残す
 * - patch_entry: 同じ行の送っていない patch_entry とまとめる(後の値が勝つ)。insert_entry にはまとめない(insert を先に送る)
 * - insert_entry・insert_tab・patch_tab: そのまま足す(タブを足す・消すの順番を変えると、サーバーで生きているタブが無い瞬間ができる)
 */
export function coalesce(ops: readonly OutboxOp[], op: NewOutboxOp, locked: number | null): EnqueuePlan {
  const free = (o: OutboxOp) => o.seq !== locked;
  if (op.kind === "set_memo") {
    return { add: op, put: [], remove: ops.filter((o) => o.kind === "set_memo" && o.tabId === op.tabId && free(o)).map((o) => o.seq) };
  }
  if (op.kind === "patch_entry") {
    const prev = ops.find((o): o is Extract<OutboxOp, { kind: "patch_entry" }> => o.kind === "patch_entry" && o.id === op.id && free(o));
    if (prev) {
      const name = op.name ?? prev.name;
      return { add: null, put: [{ ...prev, patch: { ...prev.patch, ...op.patch }, at: op.at, ...(name !== undefined ? { name } : {}) }], remove: [] };
    }
  }
  return { add: op, put: [], remove: [] };
}

/** 未同期の件数(L-20): 行列の宛先の数。同じ行・同じタブへの変更は1件、メモはタブごとに1件 */
export function pendingCount(ops: readonly OutboxOp[]): number {
  return new Set(ops.map((o) => (o.kind === "set_memo" ? `memo:${o.tabId}` : o.id))).size;
}

/** op が拒まれたとき、一緒に取り下げる後続の op の seq(同じ行・同じタブへの変更、作れなかったタブの中の行とメモ) */
export function dependents(ops: readonly OutboxOp[], op: OutboxOp): number[] {
  if (op.kind === "set_memo") return [];
  const later = ops.filter((o) => o.seq !== op.seq);
  if (op.kind !== "insert_tab") return later.filter((o) => o.kind !== "set_memo" && o.id === op.id).map((o) => o.seq);
  const rows = new Set(later.flatMap((o) => (o.kind === "insert_entry" && o.tabId === op.id ? [o.id] : [])));
  return later.filter((o) => (o.kind === "set_memo" ? o.tabId === op.id : o.id === op.id || rows.has(o.id))).map((o) => o.seq);
}

export const RESEND_BASE_MS = 3_000;
export const RESEND_MAX_MS = 30_000;
/** 続けて failures 回(1 以上)送れなかったあとの待ち: 3・6・12・24・30・30… 秒(OD-stock-feedback-10 A) */
export function resendDelay(failures: number): number {
  const exp = Math.min(Math.max(failures, 1) - 1, 10);
  return Math.min(RESEND_BASE_MS * 2 ** exp, RESEND_MAX_MS);
}
