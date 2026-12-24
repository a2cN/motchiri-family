import { describe, expect, it } from "vitest";
import { upgradeSaved } from "./legacy";

// 更新前の版(タブが無い)が端末に残したデータを、更新後の版が電波の無い所で開いても使える
const old = (id: string, createdAt: string, over = {}) => ({
  id, householdId: "h1", createdAt, updatedAt: createdAt, itemId: null, name: id, source: "manual", isChecked: false, isDismissed: false, prevStockLevel: null, deletedAt: null, ...over,
});
describe("upgradeSaved", () => {
  it("行は最初のタブ(世帯と同じ id)へ、作った順の並び・個数 1。外した行は消した行に、メモはタブに", () => {
    const got = upgradeSaved({ list: [old("b", "2"), old("a", "1"), old("x", "3", { isDismissed: true })], tabs: [], memo: "めも", outbox: [], cursor: "c", householdId: "h1" });
    expect(got.tabs).toEqual([expect.objectContaining({ id: "h1", name: "買い物リスト", memo: "めも", deletedAt: null })]);
    expect(got.list.map((e) => [e.id, e.tabId, e.quantity, e.sortOrder, e.deletedAt !== null])).toEqual([["b", "h1", 1, 2, false], ["a", "h1", 1, 1, false], ["x", "h1", 1, 3, true]]);
    expect(got.list[0]).not.toHaveProperty("isDismissed");
  });
  it("送信待ち: 追加・メモは最初のタブへ、「外す」は消すに", () => {
    const got = upgradeSaved({
      list: [], tabs: [], memo: null, cursor: "c", householdId: "h1",
      outbox: [
        { seq: 1, kind: "insert_manual", id: "n", name: "豆腐", at: "t" },
        { seq: 2, kind: "patch_entry", id: "a", patch: { isDismissed: true, isChecked: true }, at: "t", name: "a" },
        { seq: 3, kind: "patch_entry", id: "b", patch: { isDismissed: false }, at: "t" },
        { seq: 4, kind: "set_memo", body: "め", at: "t" },
      ],
    });
    expect(got.outbox).toEqual([
      { seq: 1, kind: "insert_entry", id: "n", tabId: "h1", name: "豆腐", itemId: null, source: "manual", sortOrder: 1, at: "t" },
      { seq: 2, kind: "patch_entry", id: "a", patch: { isChecked: true, deleted: true }, at: "t", name: "a" },
      { seq: 3, kind: "patch_entry", id: "b", patch: { deleted: false }, at: "t" },
      { seq: 4, kind: "set_memo", tabId: "h1", body: "め", at: "t" },
    ]);
  });
  it("新しい版のデータはそのまま。1度も同期していない端末に、タブを作らない", () => {
    const tab = { id: "t", householdId: "h1", createdAt: "1", updatedAt: "1", name: "今日", memo: "", deletedAt: null };
    const row = { ...old("a", "1"), tabId: "t", quantity: 2, sortOrder: 7.5 };
    const got = upgradeSaved({ list: [row], tabs: [tab], memo: "古い", outbox: [], cursor: "c", householdId: "h1" });
    expect(got.tabs).toEqual([tab]);
    expect(got.list).toEqual([row]);
    expect(upgradeSaved({ list: [], tabs: [], memo: null, outbox: [], cursor: null, householdId: "h1" }).tabs).toEqual([]);
    // リストが1つも無い世帯(更新前の版のデータが何も無い)
    expect(upgradeSaved({ list: [], tabs: [], memo: null, outbox: [], cursor: "c", householdId: "h1" }).tabs).toEqual([]);
  });
});
