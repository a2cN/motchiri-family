// やること管理の画面の型(要件定義 §9。DB の列は supabase/migrations/20261226140000_chores.sql)。
export type IntervalUnit = "day" | "week" | "month" | "year";
export type Interval = { count: number; unit: IntervalUnit };

type Base = { id: string; householdId: string; createdAt: string; updatedAt: string };
export type Chore = Base & { name: string; dueOn: string | null; interval: Interval | null };
/** 実施記録。「やった」日 */
export type ChoreLog = Base & { choreId: string; doneOn: string };
/** 覚書。archivedAt があるものは通常の一覧に出さない */
export type Note = Base & { title: string; body: string; archivedAt: string | null };

export type ChoreTables = { chore: Chore; chore_log: ChoreLog; note: Note };
export type ChoreTable = keyof ChoreTables;
export type ChorePatches = {
  chore: Partial<Pick<Chore, "name" | "dueOn" | "interval">>;
  chore_log: Partial<Pick<ChoreLog, "doneOn">>;
  note: Partial<Pick<Note, "title" | "body" | "archivedAt">>;
};
export type ChoreData = { chores: Chore[]; logs: ChoreLog[]; notes: Note[] };
