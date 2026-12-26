import { describe, expect, it } from "vitest";
import { genreEmoji, itemEmoji } from "./emoji";

describe("品物の絵", () => {
  it.each([
    ["牛乳", "🥛"], ["牛こま肉", "🥩"], ["豚こま肉", "🥩"], ["鶏もも肉", "🍗"], ["豆乳", "🥛"], ["卵", "🥚"], ["玉ねぎ", "🧅"],
    ["食パン", "🍞"], ["パン粉", "🌾"], ["冷凍うどん", "🍜"], ["サラダ油", "🫒"], ["トマト缶", "🥫"], ["味噌汁", "🥣"], ["絹豆腐", "🫘"],
    ["ティッシュペーパー", "🧻"], ["食器用洗剤", "🧴"], ["洗濯用洗剤", "🧺"], ["ゴミ袋", "🗑️"], ["歯みがき粉", "🪥"], ["誕生日のろうそく", "🕯️"],
  ])("%s → %s(長い語が勝つ)", (name, emoji) => expect(itemEmoji(name)).toBe(emoji));

  it("ひらがな・カタカナ・半角のちがいは区別しない", () => {
    for (const n of ["にんじん", "ニンジン", "ニンジン"]) expect(itemEmoji(n)).toBe("🥕");
  });
  it("表に無い名前はジャンルの絵、ジャンルも無ければ種別の絵", () => {
    expect(itemEmoji("ズブロッカ風なにか", "調味料")).toBe("🫙");
    expect(itemEmoji("名前だけの物")).toBe("🛒");
    expect(itemEmoji("名前だけの物", null, "supply")).toBe("🧺");
    expect(itemEmoji("名前だけの物", "お風呂", "supply")).toBe("🛁");
  });
  it("ジャンルの絵: 最初のマスタのジャンルに、すべて絵がある", () => {
    for (const g of ["野菜・果物", "魚", "肉", "調味料", "卵・乳製品", "お菓子", "冷凍食品", "主食(米・パン・麺)", "飲み物", "日用品"]) expect(genreEmoji(g), g).not.toBe("🛒");
    expect(genreEmoji("その他")).toBe("🛒");
  });
});
