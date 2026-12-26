import { describe, expect, it } from "vitest";
import { addInterval, choreRows, dueCandidate, dueParts, fullDay, intervalText, lastDoneOn, nextDue, noteRows, parseIntervalCount, shortDate } from "./chores";
import type { Chore, ChoreLog, Interval, Note } from "./types";

const TODAY = "2026-12-26";
const base = (id: string) => ({ id, householdId: "h", createdAt: `2026-01-01T00:00:0${id.length}Z`, updatedAt: "2026-01-01T00:00:00Z" });
const chore = (id: string, dueOn: string | null, interval: Interval | null = null): Chore => ({ ...base(id), name: id, dueOn, interval });
const log = (choreId: string, doneOn: string): ChoreLog => ({ ...base(`${choreId}-${doneOn}`), choreId, doneOn });
const months = (count: number): Interval => ({ count, unit: "month" });

describe("addInterval", () => {
  it.each([
    ["2026-12-26", { count: 3, unit: "month" }, "2027-03-26"],
    ["2026-12-26", { count: 10, unit: "day" }, "2027-01-05"],
    ["2026-12-26", { count: 2, unit: "week" }, "2027-01-09"],
    ["2026-01-31", { count: 1, unit: "month" }, "2026-02-28"],
    ["2028-02-29", { count: 1, unit: "year" }, "2029-02-28"],
    ["2026-11-30", { count: 3, unit: "month" }, "2027-02-28"],
    ["2026-12-31", { count: 12, unit: "month" }, "2027-12-31"],
  ] as [string, Interval, string][])("%s + %o = %s", (from, interval, to) => expect(addInterval(from, interval)).toBe(to));
});

describe("期限の候補", () => {
  const c = chore("a", "2026-12-20", months(3));
  it("最後にやった日 + 間隔(CH-F04)。今の期限と同じ・間隔が無い・記録が無いなら出さない", () => {
    expect(dueCandidate({ ...c, dueOn: "2027-04-30" }, [log("a", "2026-09-20"), log("a", "2026-12-26")])).toBe("2027-03-26");
    expect(dueCandidate(c, [log("a", "2026-09-20")])).toBeNull();
    expect(dueCandidate({ ...c, interval: null }, [log("a", "2026-12-26")])).toBeNull();
    expect(dueCandidate(c, [log("b", "2026-12-26")])).toBeNull();
  });
  it("「やった」の候補は やった日 + 間隔。間隔が無ければ空(CH-F02)", () => {
    expect(nextDue(c, TODAY, [log("a", "2026-09-20")])).toBe("2027-03-26");
    expect(nextDue(c, TODAY, [])).toBe("2027-03-26");
    expect(nextDue({ ...c, interval: null }, TODAY, [])).toBeNull();
  });
  it("もっと新しい記録があるときは、今の期限のまま", () => {
    expect(nextDue(c, "2026-03-08", [log("a", "2026-09-20")])).toBe("2026-12-20");
  });
});

describe("一覧(CH-F05・F06・F07)", () => {
  const data = {
    chores: [chore("none", null), chore("far", "2027-06-05"), chore("late", "2026-12-25"), chore("today", TODAY)],
    logs: [log("late", "2026-09-20"), log("late", "2026-06-14")],
    notes: [],
  };
  const names = (order: "asc" | "desc") => choreRows(data, order, TODAY).map((r) => r.chore.id);
  it("期限が空のものは、昇順でも降順でも最後", () => {
    expect(names("asc")).toEqual(["late", "today", "far", "none"]);
    expect(names("desc")).toEqual(["far", "today", "late", "none"]);
  });
  it("期限切れは今日より前だけ。最後にやった日は一番新しい記録", () => {
    const rows = choreRows(data, "asc", TODAY);
    expect(rows.map((r) => r.late)).toEqual([true, false, false, false]);
    expect(rows.map((r) => r.last)).toEqual(["2026-09-20", null, null, null]);
    expect(lastDoneOn("late", data.logs)).toBe("2026-09-20");
  });
});

it("覚書: 通常は更新が新しい順、アーカイブは別(NT-F02・F03)", () => {
  const note = (id: string, updatedAt: string, archivedAt: string | null = null): Note => ({ ...base(id), title: id, body: "", updatedAt, archivedAt });
  const notes = [note("a", "2026-01-01T00:00:00Z"), note("b", "2026-03-01T00:00:00Z"), note("c", "2026-02-01T00:00:00Z", "2026-02-01T00:00:00Z")];
  expect(noteRows(notes, false).map((n) => n.id)).toEqual(["b", "a"]);
  expect(noteRows(notes, true).map((n) => n.id)).toEqual(["c"]);
});

it("日付と間隔の文字。今年と違う年のときだけ年を出す", () => {
  expect(dueParts("2026-12-20", TODAY)).toEqual({ date: "12/20", note: "日" });
  expect(dueParts("2027-01-15", TODAY)).toEqual({ date: "1/15", note: "金・2027" });
  expect(shortDate("2026-09-20", TODAY)).toBe("9/20");
  expect(shortDate("2025-09-20", TODAY)).toBe("2025/9/20");
  expect(fullDay("2026-09-20")).toBe("2026/9/20(日)");
  expect(intervalText(months(3))).toBe("3か月");
  expect(["3", "３", "0", "", "1.5", "1000", "-1"].map(parseIntervalCount)).toEqual([3, 3, null, null, null, null, null]);
});
