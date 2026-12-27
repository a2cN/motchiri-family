import { describe, expect, it } from "vitest";
import { cookStats, isRecentlyCooked, mergeIngredients, resizeSuggestion, suggest } from "./logic";
import type { Recipe } from "./types";

const recipe = (id: string, tagIds: string[] = [], ingredients: Recipe["ingredients"] = []): Recipe => ({
  id, name: id, genreId: null, categoryId: null, activeMinutes: null, totalMinutes: null, url: "", steps: "", ingredients, tagIds,
});
const cook = (recipeId: string, cookedOn: string) => ({ id: recipeId + cookedOn, recipeId, planItemId: null, cookedOn });

describe("作った回数と前回の日", () => {
  it("行から数え、いちばん新しい日を前回にする", () => {
    const s = cookStats([cook("a", "2026-12-01"), cook("a", "2026-11-01"), cook("b", "2026-10-01")]);
    expect(s.get("a")).toEqual({ count: 2, last: "2026-12-01" });
    expect(s.get("c")).toBeUndefined();
  });
  it("30日以内は、今日を含めて 30 日前まで(MP-F02)", () => {
    expect(isRecentlyCooked("2026-11-26", "2026-12-26")).toBe(true);
    expect(isRecentlyCooked("2026-11-25", "2026-12-26")).toBe(false);
    expect(isRecentlyCooked(null, "2026-12-26")).toBe(false);
  });
});

describe("おすすめ(MP-F02)", () => {
  const all = [recipe("v", ["veg"]), recipe("a"), recipe("b"), recipe("c"), recipe("new", ["veg"])];
  const cooks = [cook("new", "2026-12-20")];
  const run = (n: number, random = () => 0.99, recipes = all) => suggest({ recipes, cooks, vegTagId: "veg", count: n, today: "2026-12-26", random }).map((r) => r.id);
  it("30日以内に作ったものは出さない", () => {
    expect(run(10).sort()).toEqual(["a", "b", "c", "v"]);
  });
  it("野菜たっぷりを1品以上入れる(乱数がどうでも)", () => {
    for (const x of [0, 0.3, 0.7, 0.99]) expect(run(2, () => x)).toContain("v");
  });
  it("同じ品を2回入れない。品数ぴったり", () => {
    const got = run(3);
    expect(new Set(got).size).toBe(3);
  });
  it("野菜たっぷりが条件に合わなければ、ほかで出す", () => {
    expect(run(2, () => 0, [recipe("a"), recipe("b")])).toHaveLength(2);
  });
});

describe("おすすめの品数を変える(OD-recipes-20)", () => {
  const all = [recipe("v", ["veg"]), recipe("a"), recipe("b"), recipe("c"), recipe("new")];
  const run = (ids: string[], count: number, removed: string[] = []) =>
    resizeSuggestion({ ids, removed, count, recipes: all, cooks: [cook("new", "2026-12-20")], vegTagId: "veg", today: "2026-12-26", random: () => 0.5 });
  it("増やすと、今の品の後ろに差だけ足す。自分で外した品は、ほかが無いときだけ", () => {
    expect(run(["v", "a"], 3, ["b"])).toEqual(["v", "a", "c"]);
    expect(run(["v", "a"], 9, ["b"])).toEqual(["v", "a", "c", "b"]);
  });
  it("減らすと、後ろから外す。最後の野菜たっぷりは残す", () => {
    expect(run(["a", "b", "c"], 2)).toEqual(["a", "b"]);
    expect(run(["a", "b", "v"], 2)).toEqual(["a", "v"]);
    expect(run(["a", "v"], 1)).toEqual(["v"]);
  });
  it("野菜たっぷりが無ければ、足すときに先に入れる", () => expect(run(["a"], 2)).toEqual(["a", "v"]));
});

describe("材料のまとめ(OD-recipes-11)", () => {
  it("同じ名前(全角半角を区別しない)をまとめ、分量を並べる", () => {
    const got = mergeIngredients([
      recipe("a", [], [{ name: "にんじん", amount: "1", unit: "本" }, { name: "味噌", amount: "", unit: "" }]),
      recipe("b", [], [{ name: "にんじん", amount: "2", unit: "本" }, { name: "ﾄﾏﾄ缶", amount: "1", unit: "缶" }]),
      recipe("c", [], [{ name: "トマト缶", amount: "", unit: "" }]),
    ]);
    expect(got).toEqual([
      { name: "にんじん", amounts: "1本 ＋ 2本" },
      { name: "味噌", amounts: "" },
      { name: "ﾄﾏﾄ缶", amounts: "1缶" },
    ]);
  });
});
