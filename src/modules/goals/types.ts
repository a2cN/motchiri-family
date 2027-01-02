import type { Target } from "./logic";

export type Calendar = { id: string; ownerId: string; name: string; archivedAt: string | null; createdMonth: string; celebratedMonth: string | null };
export type Stamp = { id: string; calendarId: string; emoji: string; name: string; points: number; deleted: boolean };
export type Log = { id: string; stampId: string; day: string; points: number; memo: string };
export type MonthTotal = { total: number; records: number };
export type StampInput = { emoji: string; name: string; points: number };

export type GoalData = {
  calendars: Calendar[];
  /** 消したスタンプも持つ(過去の記録の絵と名前のため) */
  stamps: Stamp[];
  targets: Record<string, Target[]>;
  /** カレンダー → 月 → 合計(DB の view) */
  totals: Record<string, Record<string, MonthTotal>>;
  /** 読んだ月の記録。キーは logKey */
  logs: Record<string, Log[]>;
};
export const logKey = (calendarId: string, month: string) => `${calendarId}:${month}`;
