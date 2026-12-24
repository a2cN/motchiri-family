import { describe, expect, it } from "vitest";
import { item, stock } from "./fixtures";
import { fromRestockUi, restockColumnsDefault, restockDefaults, restockLabel, restockSource, toRestockUi } from "./restock";

describe("補充の目安の変換(R3-9)", () => {
  it("数: null = なし、0 = 切れたら、n = 数で決める", () => {
    expect(toRestockUi({ tracking: "count", restockAtCount: null, restockAtLevel: null })).toEqual({ kind: "none" });
    expect(toRestockUi({ tracking: "count", restockAtCount: 0, restockAtLevel: null })).toEqual({ kind: "zero" });
    expect(toRestockUi({ tracking: "count", restockAtCount: 1.5, restockAtLevel: null })).toEqual({ kind: "count", n: 1.5 });
  });
  it("残量: null = なし、low = △で、out = ×で", () => {
    expect(toRestockUi({ tracking: "level", restockAtCount: null, restockAtLevel: null })).toEqual({ kind: "none" });
    expect(toRestockUi({ tracking: "level", restockAtCount: null, restockAtLevel: "low" })).toEqual({ kind: "low" });
    expect(toRestockUi({ tracking: "level", restockAtCount: null, restockAtLevel: "out" })).toEqual({ kind: "out" });
  });
  it("列への変換は往復で変わらず、管理のしかたに合わない値はなしになる", () => {
    for (const ui of [{ kind: "none" }, { kind: "zero" }, { kind: "count", n: 2 }] as const) {
      expect(toRestockUi({ tracking: "count", ...fromRestockUi("count", ui) })).toEqual(ui);
    }
    for (const ui of [{ kind: "none" }, { kind: "low" }, { kind: "out" }] as const) {
      expect(toRestockUi({ tracking: "level", ...fromRestockUi("level", ui) })).toEqual(ui);
    }
    expect(fromRestockUi("count", { kind: "low" })).toEqual({ restockAtCount: null, restockAtLevel: null });
    expect(fromRestockUi("level", { kind: "zero" })).toEqual({ restockAtCount: null, restockAtLevel: null });
  });
  it("既定値(OD-stock-uiux-18 A): 数はなし、残量は △で", () => {
    expect(restockDefaults("count")).toEqual({ kind: "none" });
    expect(restockDefaults("level")).toEqual({ kind: "low" });
    expect(restockColumnsDefault("level")).toEqual({ restockAtCount: null, restockAtLevel: "low" });
  });
  it("補足の文字(正典の部品)", () => {
    const c = (n: number | null) => ({ tracking: "count" as const, restockAtCount: n, restockAtLevel: null });
    expect(restockLabel(c(null), "本")).toBe("目安なし");
    expect(restockLabel(c(0), "本")).toBe("目安 切れたら");
    expect(restockLabel(c(1), "本")).toBe("目安 1 本以下");
    expect(restockLabel(c(1.5), "パック")).toBe("目安 1.5 パック以下");
    expect(restockLabel({ tracking: "level", restockAtCount: null, restockAtLevel: "low" }, "")).toBe("目安 △");
    expect(restockLabel({ tracking: "level", restockAtCount: null, restockAtLevel: "out" }, "")).toBe("目安 ×");
  });
});

describe("restockSource(いつもの・減ったものを追加)", () => {
  const src = (over: Parameters<typeof item>[2], ...qty: number[]) => restockSource(item("x", "x", over), qty.map((q, i) => stock(`s${i}`, "x", q)));
  it("数: 目安なしは出ない。0 は切れた、目安以下は減った、目安 0 は在庫 0 のときだけ", () => {
    expect(src({ restockAtCount: null })).toBeNull();
    expect(src({ restockAtCount: 1 }, 2)).toBeNull();
    expect(src({ restockAtCount: 2 }, 1, 1)).toBe("low");
    expect(src({ restockAtCount: 1 })).toBe("out");
    expect(src({ restockAtCount: 0 }, 1)).toBeNull();
    expect(src({ restockAtCount: 0 }, 0)).toBe("out");
  });
  it("残量: 目安 △ は △ と ×、目安 × は × だけ。目安なしは出ない", () => {
    const level = (restockAtLevel: "low" | "out" | null, stockLevel: "full" | "low" | "out") => src({ tracking: "level", unitId: null, restockAtLevel, stockLevel });
    expect([level("low", "full"), level("low", "low"), level("low", "out")]).toEqual([null, "low", "out"]);
    expect([level("out", "low"), level("out", "out"), level(null, "out")]).toEqual([null, "out", null]);
  });
  it("いつもの は、切れた・減った の次", () => {
    expect(src({ isRegular: true, restockAtCount: null }, 5)).toBe("regular");
    expect(src({ isRegular: true, restockAtCount: 5 }, 5)).toBe("low");
  });
});
