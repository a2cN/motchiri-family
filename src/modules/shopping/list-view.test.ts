import { describe, expect, it } from "vitest";
import { autoItems, candidatesFor, listView, tabView } from "./list-view";
import type { ItemName, ShoppingListEntry } from "./types";

const row = (id: string, createdAt: string, over: Partial<ShoppingListEntry> = {}): ShoppingListEntry => ({
  id, householdId: "h", tabId: "t", createdAt, updatedAt: createdAt, itemId: null, name: id, source: "manual",
  isChecked: false, quantity: 1, sortOrder: Number(createdAt), prevStockLevel: null, deletedAt: null, ...over,
});

describe("listView", () => {
  it("削除の印・ほかのタブを除き、並びの値の順(同じ値は作った順、id 順)。チェックしても動かない", () => {
    const v = listView([row("c", "3"), row("a", "1", { isChecked: true }), row("x", "2", { tabId: "t2" }), row("y", "2", { deletedAt: "T" }), row("b", "1"), row("z", "9", { sortOrder: 0.5 })], "t");
    expect(v.map((e) => e.id)).toEqual(["z", "a", "b", "c"]);
  });
  it("並びの値が同じなら、端末だけの行は最後", () => {
    expect(listView([row("a", "1"), row("b", "5", { sortOrder: 1 })], "t", new Set(["a"])).map((e) => e.id)).toEqual(["b", "a"]);
  });
});
describe("tabView", () => {
  it("削除の印を除き、作った順。端末だけのタブは最後", () => {
    const tab = (id: string, createdAt: string, deletedAt: string | null = null) => ({ id, householdId: "h", createdAt, updatedAt: "u", name: id, memo: "", deletedAt });
    expect(tabView([tab("n", "0"), tab("b", "2"), tab("x", "1", "T"), tab("a", "1")], new Set(["n"])).map((t) => t.id)).toEqual(["a", "b", "n"]);
  });
});
describe("autoItems(いつもの・減ったものを追加)", () => {
  it("切れた → 減った → いつもの。タブにある品物・同じ名前の手入力・理由の無い品物(前の版の写しを含む)は除く", () => {
    const i = (id: string, autoSource?: ItemName["autoSource"]): ItemName => ({ id, name: id, itemKind: "food", autoSource });
    const got = autoItems([i("a", "regular"), i("b", "low"), i("c", "out"), i("d", "low"), i("e", "low"), i("f", null), i("g")], [row("d", "1"), row("べつ", "2", { itemId: "e" })]);
    expect(got.map((x) => x.id)).toEqual(["c", "b", "a"]);
  });
});
describe("candidatesFor", () => {
  const items = [
    { id: "1", name: "牛乳", itemKind: "food" as const },
    { id: "2", name: "ミルク", itemKind: "supply" as const },
    { id: "3", name: "ＡＢＣ", itemKind: "food" as const },
  ];
  it("名前の部分一致(全角半角をそろえる)。空は出さない。多くて4件", () => {
    expect(candidatesFor("牛", items).map((i) => i.id)).toEqual(["1"]);
    expect(candidatesFor("abc", items).map((i) => i.id)).toEqual(["3"]);
    expect(candidatesFor("  ", items)).toEqual([]);
    expect(candidatesFor("あ", items)).toEqual([]);
  });
});
