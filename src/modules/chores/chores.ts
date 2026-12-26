import { formatDay } from "@/modules/stock/dates";
import type { Chore, ChoreData, ChoreLog, Interval, IntervalUnit, Note } from "./types";

// やることと覚書の、表示と計算の決まり(要件定義 §9、正典 docs/design/chores/)。日付は YYYY-MM-DD の文字列のまま扱う。

export const INTERVAL_UNITS: readonly { value: IntervalUnit; label: string }[] = [
  { value: "day", label: "日" },
  { value: "week", label: "週間" },
  { value: "month", label: "か月" },
  { value: "year", label: "年" },
];
export const intervalText = (i: Interval): string => `${i.count}${INTERVAL_UNITS.find((u) => u.value === i.unit)?.label ?? ""}`;

/** 日付 + 間隔。月と年は、その月に無い日なら月の最後の日にする(1/31 の1か月後は 2/28) */
export function addInterval(iso: string, { count, unit }: Interval): string {
  const [y, m, d] = iso.split("-").map(Number);
  if (unit === "day" || unit === "week") {
    return new Date(Date.UTC(y, m - 1, d + count * (unit === "week" ? 7 : 1))).toISOString().slice(0, 10);
  }
  const months = m - 1 + count * (unit === "year" ? 12 : 1);
  const last = new Date(Date.UTC(y, months + 1, 0)).getUTCDate();
  return new Date(Date.UTC(y, months, Math.min(d, last))).toISOString().slice(0, 10);
}

/** 間隔の数の欄。1〜999 の整数だけ(全角の数字も読む) */
export function parseIntervalCount(text: string): number | null {
  const t = text.normalize("NFKC").trim();
  if (!/^\d{1,3}$/.test(t)) return null;
  const n = Number(t);
  return n >= 1 ? n : null;
}

/** 実施記録を新しい順に */
export function logsOf(choreId: string, logs: readonly ChoreLog[]): ChoreLog[] {
  return logs
    .filter((l) => l.choreId === choreId)
    .sort((a, b) => (a.doneOn === b.doneOn ? cmp(b.createdAt, a.createdAt) : cmp(b.doneOn, a.doneOn)));
}

/** 最後にやった日。記録が無ければ null */
export const lastDoneOn = (choreId: string, logs: readonly ChoreLog[]): string | null => logsOf(choreId, logs)[0]?.doneOn ?? null;

/** 編集画面の候補(CH-F04): 最後にやった日 + 間隔。どちらかが無い、または今の期限と同じなら null */
export function dueCandidate(chore: Chore, logs: readonly ChoreLog[]): string | null {
  const last = lastDoneOn(chore.id, logs);
  if (!last || !chore.interval) return null;
  const due = addInterval(last, chore.interval);
  return due === chore.dueOn ? null : due;
}

/**
 * 「やった」で最初に入れておく次の期限(CH-F02)。間隔があれば「やった日 + 間隔」、無ければ空。
 * もっと新しい記録があるとき(過去の日付を後から足すとき)は、今の期限のまま。古い日から数えた期限に戻さない。
 */
export function nextDue(chore: Chore, doneOn: string, logs: readonly ChoreLog[]): string | null {
  const last = lastDoneOn(chore.id, logs);
  if (last !== null && doneOn < last) return chore.dueOn;
  return chore.interval ? addInterval(doneOn, chore.interval) : null;
}

export type SortOrder = "asc" | "desc";
export type ChoreRow = { chore: Chore; last: string | null; late: boolean };

const cmp = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/** 一覧の行(CH-F05・F06)。期限の順。期限が空のものは、どちらの順でも最後 */
export function choreRows(data: ChoreData, order: SortOrder, today: string): ChoreRow[] {
  const sign = order === "asc" ? 1 : -1;
  const last = new Map<string, string>();
  for (const l of data.logs) if (l.doneOn > (last.get(l.choreId) ?? "")) last.set(l.choreId, l.doneOn);
  return [...data.chores]
    .sort((a, b) => {
      if (a.dueOn !== b.dueOn) {
        if (a.dueOn === null) return 1;
        if (b.dueOn === null) return -1;
        return sign * cmp(a.dueOn, b.dueOn);
      }
      return cmp(a.createdAt, b.createdAt) || cmp(a.id, b.id);
    })
    .map((chore) => ({ chore, last: last.get(chore.id) ?? null, late: chore.dueOn !== null && chore.dueOn < today }));
}

/** 覚書(NT-F02・F03): 通常は更新が新しい順、アーカイブはしまった日が新しい順 */
export function noteRows(notes: readonly Note[], archived: boolean): Note[] {
  const key = (n: Note) => (archived ? (n.archivedAt ?? "") : n.updatedAt);
  return notes.filter((n) => (n.archivedAt !== null) === archived).sort((a, b) => cmp(key(b), key(a)) || cmp(a.id, b.id));
}

/** 「12/20」。今年と違う年のときは「2027/1/15」 */
export const shortDate = (iso: string, today: string): string => formatDay(iso, today).replace(/\(.\)$/, "");
/** 履歴の日付「2026/9/20(日)」。年をまたいで並ぶので、いつも年を出す */
export const fullDay = (iso: string): string => `${iso.slice(0, 4)}/${formatDay(iso)}`;

/** 一覧の左: 月/日と、下の小さい文字(曜日。今年と違う年なら年も) */
export function dueParts(iso: string, today: string): { date: string; note: string } {
  const [y, m, d] = iso.split("-").map(Number);
  const weekday = /\((.)\)$/.exec(formatDay(iso))?.[1] ?? "";
  return { date: `${m}/${d}`, note: Number(today.slice(0, 4)) === y ? weekday : `${weekday}・${y}` };
}
