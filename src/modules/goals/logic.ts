import { addDays as shiftDays, daysBetween } from "@/modules/stock/dates";

// がんばるの計算(要件 docs/features/point-calendar/spec.md)。日付は "YYYY-MM-DD"、月は "YYYY-MM" の文字列。
// 「今日」は呼ぶ側が日本時間(todayInJst)で渡す。

export const addDays = shiftDays;
export const monthOf = (day: string) => day.slice(0, 7);
export function addMonths(month: string, n: number): string {
  const [y, m] = month.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1 + n, 1)).toISOString().slice(0, 7);
}
export const daysInMonth = (month: string) => daysBetween(`${month}-01`, `${addMonths(month, 1)}-01`);
/** 0 = 日曜 */
export const weekday = (day: string) => new Date(`${day}T00:00:00Z`).getUTCDay();

export const totalText = (n: number) => (n < 0 ? `−${-n}` : String(n));
export const signed = (n: number) => (n > 0 ? `+${n}` : totalText(n));

export type Target = { month: string; points: number };
/** その月の目標。行の無い月は直前の行。最初の行より前の月は、最初の行 */
export function targetFor(targets: readonly Target[], month: string): number {
  const sorted = [...targets].sort((a, b) => a.month.localeCompare(b.month));
  const row = sorted.filter((t) => t.month <= month).pop() ?? sorted[0];
  return row?.points ?? 0;
}

export function monthScore({ month, now, created, total, target }: { month: string; now: string; created: string; total: number; target: number }): { label: string; hit: boolean } {
  if (month < created) return { label: "判定なし", hit: false };
  const hit = total >= target;
  if (month === now) return { label: hit ? "達成中!" : `あと${target - total}点`, hit };
  return { label: hit ? "達成" : "未達成", hit };
}

export type Totals = Readonly<Record<string, number>>;
type Progress = { created: string; now: string; targets: readonly Target[]; totals: Totals };
/** 記録の無い月は未達成(合計 0。目標は 1 以上) */
const hitMonth = (p: Progress, month: string) => (p.totals[month] ?? 0) >= targetFor(p.targets, month);

/** 連続達成: 終わった月を新しい順に数える */
export function streak(p: Progress): number {
  let n = 0;
  for (let m = addMonths(p.now, -1); m >= p.created && hitMonth(p, m); m = addMonths(m, -1)) n++;
  return n;
}

/** "9月"。今年でなければ "2026年12月" */
export const monthName = (month: string, now: string) => `${month.slice(0, 4) === now.slice(0, 4) ? "" : `${month.slice(0, 4)}年`}${Number(month.slice(5))}月`;

/** month の合計が delta 動いて、終わった月の結果が変わるなら、知らせの文 */
export function judgeChange(p: Progress, month: string, delta: number): { title: string; detail: string } | null {
  if (month >= p.now || month < p.created) return null;
  const after = { ...p, totals: { ...p.totals, [month]: (p.totals[month] ?? 0) + delta } };
  const hit = hitMonth(after, month);
  if (hit === hitMonth(p, month)) return null;
  return { title: `${monthName(month, p.now)}が${hit ? "達成" : "未達成"}に変わりました`, detail: `連続達成 ${streak(p)}カ月 → ${streak(after)}カ月` };
}

/** 加点を押したあとに、お祝いを出すか */
export const shouldCelebrate = (x: { month: string; now: string; points: number; totalAfter: number; target: number; celebrated: string | null }) =>
  x.month === x.now && x.points > 0 && x.totalAfter >= x.target && x.celebrated !== x.now;

/** 1日のマスに出す絵。cap を超えたら cap−1 個と残りの数 */
export function dayPics(emojis: readonly string[], cap: number): { shown: string[]; more: number } {
  if (emojis.length <= cap) return { shown: [...emojis], more: 0 };
  return { shown: emojis.slice(0, cap - 1), more: emojis.length - cap + 1 };
}

/** 1〜max の整数だけ。それ以外は null */
export function parsePoints(text: string, max: number): number | null {
  const t = text.trim();
  if (!/^\d+$/.test(t)) return null;
  const n = Number(t);
  return n >= 1 && n <= max ? n : null;
}

export const isFuture = (day: string, today: string) => day > today;

export const lastEmoji = (text: string) => [...new Intl.Segmenter("ja").segment(text.trim())].pop()?.segment ?? "";

/** 前回見たカレンダー。無くなっていた(削除・しまった)ら、自分の最初のもの */
export function pickCalendar(calendars: readonly { id: string; ownerId: string; archivedAt: string | null }[], userId: string, lastId: string | null): string | null {
  const live = calendars.filter((c) => !c.archivedAt);
  return (live.find((c) => c.id === lastId) ?? live.find((c) => c.ownerId === userId))?.id ?? null;
}
