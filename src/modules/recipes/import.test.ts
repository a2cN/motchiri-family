import { describe, expect, it } from "vitest";
import { parseImport } from "./import";

describe("取り込み(RC-F02・F08)", () => {
  const full = {
    name: " 豚汁 ", genre: "和食", category: "汁物", tags: ["作り置き"], active_minutes: 20, total_minutes: 40,
    url: "https://example.com/a", ingredients: [{ name: "大根", amount: "1/4", unit: "本" }, { name: "味噌" }], steps: ["切る", "煮る"],
  };
  it("前後の文やコードの囲みがあっても、{ から } までを読む", () => {
    const r = parseImport("はい、どうぞ。\n```json\n" + JSON.stringify(full) + "\n```");
    expect(r).toEqual({
      name: "豚汁", genre: "和食", category: "汁物", tags: ["作り置き"], activeMinutes: 20, totalMinutes: 40, url: "https://example.com/a",
      ingredients: [{ name: "大根", amount: "1/4", unit: "本" }, { name: "味噌", amount: "", unit: "" }], steps: "切る\n煮る",
    });
  });
  it("名前が空でも、材料か手順があれば読む(編集画面で足す)", () => {
    expect(parseImport('{"ingredients":[{"name":"卵"}]}')).toMatchObject({ name: "", ingredients: [{ name: "卵", amount: "", unit: "" }] });
  });
  it("中身が何も無い・JSON でないものは読まない", () => {
    expect(parseImport("豚汁のレシピです")).toBeNull();
    expect(parseImport('{"ingredients": []}')).toBeNull();
    expect(parseImport("{ こわれた")).toBeNull();
  });
  it("形の違う値は空にする。http でないリンクは捨てる。数は文字でも受ける", () => {
    const r = parseImport('{"name":"a","url":"javascript:alert(1)","active_minutes":"15","total_minutes":-1,"ingredients":[{"amount":"1"},{"name":"卵","amount":2}],"steps":"混ぜる"}');
    expect(r).toMatchObject({ url: "", activeMinutes: 15, totalMinutes: null, ingredients: [{ name: "卵", amount: "2", unit: "" }], steps: "混ぜる" });
  });
});
