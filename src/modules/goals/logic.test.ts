import { describe, expect, it } from "vitest";
import { addDays, addMonths, dayPics, daysInMonth, isFuture, judgeChange, lastEmoji, monthName, monthOf, monthScore, parsePoints, pickCalendar, shouldCelebrate, signed, streak, targetFor, totalText } from "./logic";

const targets = [
  { month: "2026-11", points: 120 },
  { month: "2026-12", points: 150 },
];

describe("日付と月", () => {
  it("月と日を足し引きする(年をまたぐ)", () => {
    expect(monthOf("2027-01-20")).toBe("2027-01");
    expect(addMonths("2027-01", -1)).toBe("2026-12");
    expect(addDays("2027-01-01", -1)).toBe("2026-12-31");
    expect(daysInMonth("2027-02")).toBe(28);
  });
});

describe("点の表し方(AC-11)", () => {
  it("合計はマイナスをそのまま、記録の点は符号を付ける", () => {
    expect(totalText(-40)).toBe("−40");
    expect(totalText(139)).toBe("139");
    expect(signed(15)).toBe("+15");
    expect(signed(-15)).toBe("−15");
    expect(signed(0)).toBe("0");
  });
});

describe("月の目標(AC-12)", () => {
  it("行の無い月は直前の行を引き継ぎ、過去の月は変わらない", () => {
    expect(targetFor(targets, "2027-01")).toBe(150);
    expect(targetFor(targets, "2027-05")).toBe(150);
    expect(targetFor(targets, "2026-11")).toBe(120);
    expect(targetFor([...targets, { month: "2027-01", points: 10 }], "2026-12")).toBe(150);
  });
  it("作った月より前は、最初の目標を見せる", () => {
    expect(targetFor(targets, "2026-08")).toBe(120);
  });
});

describe("月の状態", () => {
  const base = { created: "2026-11", now: "2027-01", target: 150 };
  it("今月は あとN点 / 達成中!", () => {
    expect(monthScore({ ...base, month: "2027-01", total: 139 })).toEqual({ label: "あと11点", hit: false });
    expect(monthScore({ ...base, month: "2027-01", total: 150 })).toEqual({ label: "達成中!", hit: true });
    expect(monthScore({ ...base, month: "2027-01", total: -40 })).toEqual({ label: "あと190点", hit: false });
  });
  it("終わった月は 達成 / 未達成、作った月より前は 判定なし", () => {
    expect(monthScore({ ...base, month: "2026-12", total: 150 })).toEqual({ label: "達成", hit: true });
    expect(monthScore({ ...base, month: "2026-12", total: 149 })).toEqual({ label: "未達成", hit: false });
    expect(monthScore({ ...base, month: "2026-10", total: 999 })).toEqual({ label: "判定なし", hit: false });
  });
});

describe("連続達成(AC-13)", () => {
  const t = [{ month: "2026-09", points: 100 }];
  const run = (totals: Record<string, number>, created = "2026-09") => streak({ created, now: "2027-01", targets: t, totals });
  it("終わった月だけを数え、今月は数えない", () => {
    expect(run({ "2026-11": 100, "2026-12": 100, "2027-01": 500 })).toBe(2);
    expect(run({ "2027-01": 500 })).toBe(0);
  });
  it("未達成の月で切れる。記録の無い月は未達成", () => {
    expect(run({ "2026-09": 100, "2026-10": 99, "2026-11": 100, "2026-12": 100 })).toBe(2);
    expect(run({ "2026-09": 100, "2026-10": 100, "2026-12": 100 })).toBe(1);
  });
  it("作った月より前は数えない", () => {
    expect(run({ "2026-10": 100, "2026-11": 100, "2026-12": 100 }, "2026-11")).toBe(2);
  });
});

describe("カレンダーごとに分かれる(AC-03)", () => {
  it("合計と目標を渡したカレンダーの分だけで数える", () => {
    const t = [{ month: "2026-11", points: 10 }];
    expect(streak({ created: "2026-11", now: "2027-01", targets: t, totals: { "2026-11": 10, "2026-12": 10 } })).toBe(2);
    expect(streak({ created: "2026-11", now: "2027-01", targets: t, totals: {} })).toBe(0);
  });
});

describe("過去の月の結果が変わった知らせ(AC-14)", () => {
  const p = { created: "2026-09", now: "2027-01", targets: [{ month: "2026-09", points: 100 }] };
  const totals = { "2026-09": 100, "2026-10": 100, "2026-11": 100, "2026-12": 100 };
  it("達成→未達成", () => {
    expect(judgeChange({ ...p, totals }, "2026-09", -5)).toEqual({ title: "2026年9月が未達成に変わりました", detail: "連続達成 4カ月 → 3カ月" });
  });
  it("未達成→達成。年が違えば年も出す", () => {
    expect(judgeChange({ ...p, totals: { ...totals, "2026-12": 95 } }, "2026-12", 5)).toEqual({ title: "2026年12月が達成に変わりました", detail: "連続達成 0カ月 → 4カ月" });
  });
  it("結果が変わらない・今月・作った月より前は知らせない", () => {
    expect(judgeChange({ ...p, totals }, "2026-09", 5)).toBeNull();
    expect(judgeChange({ ...p, totals }, "2027-01", 500)).toBeNull();
    expect(judgeChange({ ...p, totals }, "2026-08", 500)).toBeNull();
  });
});

describe("お祝い(AC-15・23)", () => {
  const base = { month: "2027-01", now: "2027-01", points: 5, totalAfter: 100, target: 100, celebrated: null };
  it("今月の加点で目標以上になり、まだ出していないときだけ", () => {
    expect(shouldCelebrate(base)).toBe(true);
    expect(shouldCelebrate({ ...base, totalAfter: 99 })).toBe(false);
    expect(shouldCelebrate({ ...base, celebrated: "2027-01" })).toBe(false);
    expect(shouldCelebrate({ ...base, celebrated: "2026-12" })).toBe(true);
  });
  it("減点と過去の月では出さない", () => {
    expect(shouldCelebrate({ ...base, points: -3, totalAfter: 120 })).toBe(false);
    expect(shouldCelebrate({ ...base, month: "2026-12" })).toBe(false);
  });
  it("目標を下げて越えていても、次の加点で出す", () => {
    expect(shouldCelebrate({ ...base, totalAfter: 150 })).toBe(true);
  });
});

describe("1日の絵(AC-19)", () => {
  const e = ["a", "b", "c", "d", "e", "f", "g"];
  it("枠4: 4件まではそのまま、5件以上は3つと残り", () => {
    expect(dayPics(e.slice(0, 4), 4)).toEqual({ shown: ["a", "b", "c", "d"], more: 0 });
    expect(dayPics(e.slice(0, 5), 4)).toEqual({ shown: ["a", "b", "c"], more: 2 });
  });
  it("枠6(iPad 縦): 7件以上は5つと残り", () => {
    expect(dayPics(e.slice(0, 6), 6).more).toBe(0);
    expect(dayPics(e, 6)).toEqual({ shown: e.slice(0, 5), more: 2 });
  });
});

describe("入力(AC-07・10)", () => {
  it("点は 1〜100、目標は 1〜9999 の整数だけ", () => {
    expect([parsePoints("1", 100), parsePoints("100", 100), parsePoints(" 9999 ", 9999)]).toEqual([1, 100, 9999]);
    for (const bad of ["", "0", "101", "1.5", "-3", "abc", "1e2"]) expect(parsePoints(bad, 100)).toBeNull();
    expect(parsePoints("10000", 9999)).toBeNull();
  });
  it("未来の日は押せない", () => {
    expect(isFuture("2027-01-03", "2027-01-02")).toBe(true);
    expect(isFuture("2027-01-02", "2027-01-02")).toBe(false);
  });
  it("絵は最後の1文字", () => {
    expect(lastEmoji("🚶🏋️")).toBe("🏋️");
    expect(lastEmoji("  ")).toBe("");
  });
});

describe("最初に出すカレンダー(AC-18)", () => {
  const cals = [
    { id: "x", ownerId: "other", archivedAt: null },
    { id: "a", ownerId: "me", archivedAt: null },
    { id: "b", ownerId: "me", archivedAt: null },
    { id: "z", ownerId: "me", archivedAt: "2027-01-01T00:00:00Z" },
  ];
  it("前回見たもの(家族のものでもよい)", () => {
    expect(pickCalendar(cals, "me", "b")).toBe("b");
    expect(pickCalendar(cals, "me", "x")).toBe("x");
  });
  it("無くなっていた・しまったら、自分の最初のもの。無ければ null", () => {
    expect(pickCalendar(cals, "me", "gone")).toBe("a");
    expect(pickCalendar(cals, "me", "z")).toBe("a");
    expect(pickCalendar(cals, "me", null)).toBe("a");
    expect(pickCalendar([cals[0]], "me", null)).toBeNull();
  });
});

describe("月の名前", () => {
  it("今年なら月だけ", () => {
    expect(monthName("2027-01", "2027-03")).toBe("1月");
    expect(monthName("2026-12", "2027-03")).toBe("2026年12月");
  });
});
