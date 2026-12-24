import { describe, expect, it } from "vitest";
import { planMove } from "./reorder";

const rows = (...n: number[]) => n.map((sortOrder, i) => ({ id: "abcdefg"[i], sortOrder }));
const apply = (r: Array<{ id: string; sortOrder: number }>, id: string, to: number) => {
  const p = new Map(planMove(r, id, to).map((x) => [x.id, x.sortOrder]));
  return r.map((x) => ({ ...x, sortOrder: p.get(x.id) ?? x.sortOrder })).sort((a, b) => a.sortOrder - b.sortOrder);
};
const ids = (r: Array<{ id: string }>) => r.map((x) => x.id).join("");

describe("planMove(動かした行の並びの値)", () => {
  it("先頭・間・末尾へ。動かした行だけを変える", () => {
    expect(ids(apply(rows(1, 2, 3), "c", 0))).toBe("cab");
    expect(ids(apply(rows(1, 2, 3), "a", 1))).toBe("bac");
    expect(ids(apply(rows(1, 2, 3), "a", 2))).toBe("bca");
    expect(planMove(rows(1, 2, 3), "a", 2)).toHaveLength(1);
  });
  it("動いていない・知らない行・1行だけなら、何も変えない。範囲の外は端に寄せる", () => {
    expect(planMove(rows(1, 2, 3), "b", 1)).toEqual([]);
    expect(planMove(rows(1, 2, 3), "z", 1)).toEqual([]);
    expect(planMove(rows(1), "a", 5)).toEqual([]);
    expect(ids(apply(rows(1, 2, 3), "a", 99))).toBe("bca");
  });
  it("前後の値が同じ(2台が同時に足した)・差が尽きたときは、番号を振り直す", () => {
    expect(ids(apply(rows(1, 1, 1), "c", 1))).toBe("acb");
    let r = rows(1, 2, 3);
    for (let i = 0; i < 200; i++) {
      const last = r[2].id;
      const next = apply(r, last, 1);
      expect(next[1].id).toBe(last);
      r = next;
    }
  });
});
