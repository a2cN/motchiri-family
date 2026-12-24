import { describe, expect, it } from "vitest";
import { RESEND_BASE_MS, RESEND_MAX_MS, applyOps, coalesce, dependents, pendingCount, resendDelay } from "./outbox";
import type { EntryPatch, OutboxOp, ShoppingListEntry, ShoppingTab } from "./types";

const H = "h1";
const tab = (over: Partial<ShoppingTab> = {}): ShoppingTab => ({ id: "t1", householdId: H, createdAt: "C", updatedAt: "U", name: "今日", memo: "", deletedAt: null, ...over });
const row = (id: string, over: Partial<ShoppingListEntry> = {}): ShoppingListEntry => ({
  id, householdId: H, tabId: "t1", createdAt: "2026-11-14T00:00:00Z", updatedAt: "2026-11-14T00:00:00Z", itemId: null, name: id, source: "manual",
  isChecked: false, quantity: 1, sortOrder: 1, prevStockLevel: null, deletedAt: null, ...over,
});
const patch = (seq: number, id: string, p: EntryPatch, at = "t"): OutboxOp => ({ seq, kind: "patch_entry", id, patch: p, at });

describe("applyOps(画面の値 = 写し + 行列)", () => {
  it("写しに行列を順に当てる: チェック・個数・削除の印", () => {
    const { list } = applyOps([row("a"), row("b"), row("c")], [], [patch(1, "a", { isChecked: true }), patch(2, "b", { quantity: 3 }), patch(3, "c", { deleted: true }, "T")], H);
    expect(list.find((e) => e.id === "a")?.isChecked).toBe(true);
    expect(list.find((e) => e.id === "b")?.quantity).toBe(3);
    expect(list.find((e) => e.id === "c")?.deletedAt).toBe("T");
  });
  it("deleted: false は削除の印を外す", () => {
    const { list } = applyOps([row("a", { deletedAt: "T" })], [], [patch(1, "a", { deleted: false })], H);
    expect(list[0].deletedAt).toBeNull();
  });
  it("insert_entry は写しに無ければ行を足す(あれば足さない = 冪等)", () => {
    const op: OutboxOp = { seq: 1, kind: "insert_entry", id: "n1", tabId: "t1", name: "豆乳", itemId: null, source: "manual", sortOrder: 4, at: "2026-11-14T01:00:00Z" };
    const once = applyOps([], [], [op], H).list;
    expect(once).toEqual([expect.objectContaining({ id: "n1", name: "豆乳", source: "manual", itemId: null, createdAt: "2026-11-14T01:00:00Z", householdId: H })]);
    const twice = applyOps(once, [], [op, op], H).list;
    expect(twice).toHaveLength(1);
  });
  it("タブ: 足す・名前・メモ・消す。無いタブへの変更は無視する", () => {
    const { tabs } = applyOps([], [tab({ memo: "古い" })], [
      { seq: 1, kind: "set_memo", tabId: "t1", body: "新しい", at: "T" },
      { seq: 2, kind: "insert_tab", id: "t2", name: "明日", at: "T" },
      { seq: 3, kind: "patch_tab", id: "t2", patch: { name: "日曜" }, at: "T" },
      { seq: 4, kind: "patch_tab", id: "t1", patch: { deleted: true }, at: "T" },
      { seq: 5, kind: "set_memo", tabId: "zzz", body: "x", at: "T" },
    ], H);
    expect(tabs).toEqual([tab({ memo: "新しい", deletedAt: "T" }), expect.objectContaining({ id: "t2", name: "日曜", memo: "", deletedAt: null })]);
  });
  it("無い行への patch は無視する", () => {
    expect(applyOps([], [], [patch(1, "zzz", { isChecked: true })], H).list).toEqual([]);
  });
});

describe("coalesce(合流)", () => {
  it("同じ行の送っていない patch_entry は1つにまとめ(後の値が勝つ)、位置と seq は変わらない", () => {
    const ops = [patch(1, "a", { isChecked: true }), patch(2, "b", { isChecked: true })];
    const plan = coalesce(ops, { kind: "patch_entry", id: "a", patch: { isChecked: false, quantity: 2 }, at: "t2" }, null);
    expect(plan.add).toBeNull();
    expect(plan.put).toEqual([{ seq: 1, kind: "patch_entry", id: "a", patch: { isChecked: false, quantity: 2 }, at: "t2" }]);
  });
  it("送信中の op には触れず、新しい op として足す", () => {
    const ops = [patch(1, "a", { isChecked: true })];
    const plan = coalesce(ops, { kind: "patch_entry", id: "a", patch: { isChecked: false }, at: "t2" }, 1);
    expect(plan.put).toEqual([]);
    expect(plan.add).toMatchObject({ kind: "patch_entry", id: "a" });
  });
  it("insert_entry のあとの patch_entry はまとめない(insert を先に送る)", () => {
    const ops: OutboxOp[] = [{ seq: 1, kind: "insert_entry", id: "n", tabId: "t1", name: "x", itemId: null, source: "manual", sortOrder: 1, at: "t" }];
    const plan = coalesce(ops, { kind: "patch_entry", id: "n", patch: { isChecked: true }, at: "t" }, null);
    expect(plan.add).toMatchObject({ kind: "patch_entry" });
    expect(plan.put).toEqual([]);
  });
  it("set_memo は送っていないものを消して最後の1つだけ残す(送信中は残す)", () => {
    const ops: OutboxOp[] = [
      { seq: 1, kind: "set_memo", tabId: "t1", body: "a", at: "t" },
      { seq: 2, kind: "set_memo", tabId: "t1", body: "ab", at: "t" },
    ];
    const plan = coalesce(ops, { kind: "set_memo", tabId: "t1", body: "abc", at: "t" }, 1);
    expect(plan.remove).toEqual([2]);
    expect(plan.add).toMatchObject({ body: "abc" });
  });
});

describe("タブの op", () => {
  it("別のタブのメモは消さない。タブの変更はまとめない(足す・消すの順番を変えない)", () => {
    const ops: OutboxOp[] = [{ seq: 1, kind: "set_memo", tabId: "t1", body: "a", at: "t" }, { seq: 2, kind: "patch_tab", id: "t1", patch: { name: "x" }, at: "t" }];
    expect(coalesce(ops, { kind: "set_memo", tabId: "t2", body: "b", at: "t" }, null).remove).toEqual([]);
    expect(coalesce(ops, { kind: "patch_tab", id: "t1", patch: { deleted: true }, at: "t" }, null)).toMatchObject({ put: [], remove: [], add: { kind: "patch_tab" } });
  });
  it("dependents: タブを作れなかったら、中の行・メモ・後の変更も取り下げる。ほかのタブには触れない", () => {
    const add = (seq: number, id: string, tabId: string): OutboxOp => ({ seq, kind: "insert_entry", id, tabId, name: id, itemId: null, source: "manual", sortOrder: 1, at: "t" });
    const first: OutboxOp = { seq: 1, kind: "insert_tab", id: "t2", name: "明日", at: "t" };
    const ops: OutboxOp[] = [first, add(2, "a", "t2"), patch(3, "a", { isChecked: true }), { seq: 4, kind: "set_memo", tabId: "t2", body: "m", at: "t" }, add(5, "b", "t1"), patch(6, "b", {}), { seq: 7, kind: "patch_tab", id: "t2", patch: { name: "x" }, at: "t" }];
    expect(dependents(ops, first)).toEqual([2, 3, 4, 7]);
    expect(dependents(ops, ops[4])).toEqual([6]);
    expect(dependents(ops, ops[3])).toEqual([]);
  });
});

describe("pendingCount(L-20: 宛先の数)", () => {
  it("同じ行への変更は1件、メモは1件", () => {
    expect(pendingCount([patch(1, "a", { isChecked: true }), patch(2, "a", { quantity: 2 }), patch(3, "b", {}), { seq: 4, kind: "set_memo", tabId: "t1", body: "", at: "t" }])).toBe(3);
    expect(pendingCount([])).toBe(0);
  });
});

describe("resendDelay(F8: 送れなかったあとの待ち。OD-stock-feedback-10 A)", () => {
  it("3秒から倍々で、30秒が上限(3・6・12・24・30・30・30 秒)", () => {
    expect([1, 2, 3, 4, 5, 6, 7].map(resendDelay)).toEqual([3000, 6000, 12000, 24000, 30000, 30000, 30000]);
    expect(RESEND_BASE_MS).toBe(3000);
    expect(RESEND_MAX_MS).toBe(30000);
  });
  it("極端に大きな回数でも上限を超えない", () => {
    expect(resendDelay(1000)).toBe(30000);
  });
});

describe("coalesce は patch_entry の name を保つ(F5)", () => {
  it("同じ行の patch_entry をまとめても、積んだときの名前が残る", () => {
    const ops: OutboxOp[] = [{ seq: 1, kind: "patch_entry", id: "a", patch: { isChecked: true }, at: "t1", name: "豆腐" }];
    const plan = coalesce(ops, { kind: "patch_entry", id: "a", patch: { isChecked: false }, at: "t2", name: "豆腐" }, null);
    expect(plan.put[0]).toMatchObject({ seq: 1, patch: { isChecked: false }, name: "豆腐" });
  });
  it("後の op に名前が無くても、前の op の名前を残す", () => {
    const ops: OutboxOp[] = [{ seq: 1, kind: "patch_entry", id: "a", patch: { isChecked: true }, at: "t1", name: "豆腐" }];
    const plan = coalesce(ops, { kind: "patch_entry", id: "a", patch: { isChecked: false }, at: "t2" }, null);
    expect(plan.put[0]).toMatchObject({ name: "豆腐" });
  });
});
