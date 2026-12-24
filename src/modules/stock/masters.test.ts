import { describe, expect, it } from "vitest";
import { data, genres, item, stock } from "./fixtures";
import { checkMasterName, genreGroups, isMasterInUse, newGenreOrder, nextSortOrder, softReferences, sortMasters } from "./masters";
import type { Genre } from "./types";

describe("isMasterInUse(固い参照だけ。承認済みモックの usedBy と同じ)", () => {
  it("ジャンル: 食材の品物が使っていれば使用中(在庫の有無によらない)", () => {
    const d = data([item("milk", "牛乳")]);
    expect(isMasterInUse("genre", "g-dairy", d)).toBe(true);
    expect(isMasterInUse("genre", "g-meat", d)).toBe(false);
  });
  it("場所: 在庫の場所と残量で管理の品物の場所は使用中。ジャンルの既定・数で管理の前回の場所は使用中でない", () => {
    const d = data(
      [item("milk", "牛乳", { locationId: "loc-freezer" }), item("mayo", "マヨ", { tracking: "level", unitId: null, stockLevel: "full", locationId: "loc-shelf" })],
      [stock("s1", "milk", 1, { locationId: "loc-veg" })],
    );
    expect(isMasterInUse("location", "loc-veg", d)).toBe(true);
    expect(isMasterInUse("location", "loc-shelf", d)).toBe(true);
    expect(isMasterInUse("location", "loc-freezer", d)).toBe(false); // 数で管理の前回の場所だけ
    expect(isMasterInUse("location", "loc-fridge", d)).toBe(false); // ジャンルの既定だけ
  });
  it("単位: 数で管理の品物が使っていれば使用中。残量で管理に残した単位は使用中でない", () => {
    const d = data([item("milk", "牛乳", { unitId: "u-pack" }), item("mayo", "マヨ", { tracking: "level", unitId: "u-g", stockLevel: "full" })]);
    expect(isMasterInUse("unit", "u-pack", d)).toBe(true);
    expect(isMasterInUse("unit", "u-g", d)).toBe(false);
  });
});

describe("softReferences(消すと trigger が空にする行)", () => {
  it("場所: 既定にしているジャンルと、数で管理の品物の前回の場所", () => {
    const d = data([item("milk", "牛乳", { locationId: "loc-fridge" }), item("mayo", "マヨ", { tracking: "level", unitId: null, stockLevel: "full", locationId: "loc-fridge" })]);
    const refs = softReferences("location", "loc-fridge", d);
    expect(refs.filter((r) => r.table === "genre").map((r) => r.id).sort()).toEqual(["g-dairy", "g-meat", "g-veg"]);
    expect(refs.filter((r) => r.table === "item")).toEqual([{ table: "item", id: "milk", column: "location_id" }]);
  });
  it("単位: 残量で管理の品物に残した単位", () => {
    const d = data([item("mayo", "マヨ", { tracking: "level", unitId: "u-g", stockLevel: "full" })]);
    expect(softReferences("unit", "u-g", d)).toEqual([{ table: "item", id: "mayo", column: "unit_id" }]);
  });
  it("ジャンルは無い", () => {
    expect(softReferences("genre", "g-veg", data([item("a", "あ", { genreId: "g-veg" })]))).toEqual([]);
  });
});

describe("名前・並び", () => {
  it("前後の空白を除いて完全一致で比べる。空は empty、自分自身は除く", () => {
    const d = data();
    expect(checkMasterName("genre", "  野菜・果物 ", d)).toEqual({ ok: false, error: "taken" });
    expect(checkMasterName("genre", "野菜・果物", d, "g-veg")).toEqual({ ok: true, name: "野菜・果物" });
    expect(checkMasterName("genre", "   ", d)).toEqual({ ok: false, error: "empty" });
    expect(checkMasterName("location", " 乾物棚 ", d)).toEqual({ ok: true, name: "乾物棚" });
    expect(checkMasterName("unit", "個 ", d)).toEqual({ ok: false, error: "taken" });
  });
  it("次の並び = 最大 + 1(無ければ 1)", () => {
    expect(nextSortOrder([])).toBe(1);
    expect(nextSortOrder([{ sortOrder: 3 }, { sortOrder: 9 }, { sortOrder: 4 }])).toBe(10);
  });
  it("sort_order → 作った順 → id", () => {
    const rows = [
      { sortOrder: 2, createdAt: "b", id: "z" },
      { sortOrder: 1, createdAt: "c", id: "y" },
      { sortOrder: 2, createdAt: "a", id: "x" },
      { sortOrder: 2, createdAt: "a", id: "w" },
    ];
    expect(sortMasters(rows).map((r) => r.id)).toEqual(["y", "w", "x", "z"]);
  });
});

describe("買い物リストのまとまりの順(stock-route)", () => {
  const g = (id: string, name: string, sortOrder: number, isSupply = false): Genre => ({ ...genres[0], id, name, sortOrder, isSupply });
  it("並び順どおり。日用品の行・「その他」は決まった key になる", () => {
    const rows = [g("o", "その他", 3), g("s", "日用品", 1.5, true), g("v", "野菜・果物", 1), g("m", "肉", 2)];
    expect(genreGroups(rows).map((x) => [x.key, x.id])).toEqual([["v", "v"], ["supply", "s"], ["m", "m"], ["other", "o"]]);
  });
  it("日用品の行が無ければ「その他」の手前、「その他」が無ければ最後に補う", () => {
    expect(genreGroups([g("v", "野菜・果物", 1), g("o", "その他", 2)]).map((x) => x.name)).toEqual(["野菜・果物", "日用品", "その他"]);
    expect(genreGroups([]).map((x) => x.name)).toEqual(["日用品", "その他"]);
  });
  it("足すジャンルは「その他」の手前。先頭にあればその前、無ければ最後", () => {
    expect(newGenreOrder([g("v", "野菜・果物", 1), g("s", "日用品", 2, true), g("o", "その他", 3)])).toBe(2.5);
    expect(newGenreOrder([g("o", "その他", 3), g("v", "野菜・果物", 4)])).toBe(2);
    expect(newGenreOrder([g("v", "野菜・果物", 4)])).toBe(5);
  });
  it("「日用品」という名前の食材のジャンルは作れない", () => {
    expect(checkMasterName("genre", "日用品", data())).toEqual({ ok: false, error: "taken" });
    expect(checkMasterName("location", "日用品", data())).toEqual({ ok: true, name: "日用品" });
  });
});
