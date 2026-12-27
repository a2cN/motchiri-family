import type { Database } from "./database.types";
import { getSupabase } from "./client";
import type { Chore, ChoreData, ChoreLog, ChorePatches, ChoreTable, ChoreTables, IntervalUnit, Note } from "@/modules/chores/types";

// やることと覚書の読み書き(supabase-js を呼ぶのは src/lib/supabase/ だけ)。
// 結果は画面の型(camelCase)に直して返す。失敗は種類だけを返し、エラーの中身は画面に出さない。

type Tables = Database["public"]["Tables"];
type Row<T extends ChoreTable> = Tables[T]["Row"];

/** not_found: 相手が先に消していた。failed: 通信・そのほか */
export type ChoreResult<T> = { ok: true; value: T } | { ok: false; reason: "not_found" | "failed" };

const base = (r: { id: string; household_id: string; created_at: string; updated_at: string }) => ({
  id: r.id, householdId: r.household_id, createdAt: r.created_at, updatedAt: r.updated_at,
});
const toChore = (r: Row<"chore">): Chore => ({
  ...base(r),
  name: r.name,
  dueOn: r.due_on,
  interval: r.interval_count !== null && r.interval_unit !== null ? { count: r.interval_count, unit: r.interval_unit as IntervalUnit } : null,
});
const toLog = (r: Row<"chore_log">): ChoreLog => ({ ...base(r), choreId: r.chore_id, doneOn: r.done_on });
const toNote = (r: Row<"note">): Note => ({ ...base(r), title: r.title, body: r.body, archivedAt: r.archived_at });

/** DB の行(Realtime の知らせの行も同じ形)を画面の型に直す */
export function toChoreRow<T extends ChoreTable>(table: T, r: unknown): ChoreTables[T] {
  const row = table === "chore" ? toChore(r as Row<"chore">) : table === "chore_log" ? toLog(r as Row<"chore_log">) : toNote(r as Row<"note">);
  return row as ChoreTables[T];
}

/** 画面の型の列 → DB の列。渡された列だけ */
function toColumns(patch: ChorePatches["chore"] & ChorePatches["chore_log"] & ChorePatches["note"] & { choreId?: string }): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  if (patch.name !== undefined) out.name = patch.name;
  if (patch.dueOn !== undefined) out.due_on = patch.dueOn;
  if (patch.interval !== undefined) {
    out.interval_count = patch.interval?.count ?? null;
    out.interval_unit = patch.interval?.unit ?? null;
  }
  if (patch.choreId !== undefined) out.chore_id = patch.choreId;
  if (patch.doneOn !== undefined) out.done_on = patch.doneOn;
  if (patch.title !== undefined) out.title = patch.title;
  if (patch.body !== undefined) out.body = patch.body;
  if (patch.archivedAt !== undefined) out.archived_at = patch.archivedAt;
  return out;
}

const failed = { ok: false, reason: "failed" } as const;
async function guarded<T>(run: () => Promise<ChoreResult<T>>): Promise<ChoreResult<T>> {
  try {
    return await run();
  } catch {
    return failed;
  }
}

export function fetchChoreData(householdId: string, signal: AbortSignal): Promise<ChoreResult<ChoreData>> {
  return guarded(async () => {
    const db = getSupabase();
    const [chores, logs, notes] = await Promise.all([
      db.from("chore").select("*").eq("household_id", householdId).abortSignal(signal),
      fetchLogs(householdId, signal),
      db.from("note").select("*").eq("household_id", householdId).abortSignal(signal),
    ]);
    if (chores.error || logs === null || notes.error) return failed;
    return { ok: true, value: { chores: chores.data.map(toChore), logs, notes: notes.data.map(toNote) } };
  });
}

/** Data API は1回に最大 1000 行。記録は増え続けるので、全部になるまで続けて読む */
const PAGE = 1000;
async function fetchLogs(householdId: string, signal: AbortSignal): Promise<ChoreLog[] | null> {
  const out: ChoreLog[] = [];
  for (;;) {
    const { data, error } = await getSupabase()
      .from("chore_log").select("*").eq("household_id", householdId).order("id").range(out.length, out.length + PAGE - 1).abortSignal(signal);
    if (error) return null;
    out.push(...data.map(toLog));
    if (data.length < PAGE) return out;
  }
}

/** 新しい行。同じ id が既にあれば(送り直し)、その行を返す */
export function insertChoreRow<T extends ChoreTable>(table: T, row: ChoreTables[T], signal: AbortSignal): Promise<ChoreResult<ChoreTables[T]>> {
  return guarded(async () => {
    const db = getSupabase();
    const name: ChoreTable = table;
    const columns = { ...toColumns(row), id: row.id, household_id: row.householdId } as never;
    const { data, error } = await db.from(name).insert(columns).select().abortSignal(signal).single();
    if (!error) return { ok: true, value: toChoreRow(table, data) };
    if (error.code === "23505") {
      const again = await db.from(name).select().eq("id", row.id).abortSignal(signal).maybeSingle();
      if (again.data) return { ok: true, value: toChoreRow(table, again.data) };
    }
    // 記録を足す先のやることが、もう無い
    return error.code === "23503" ? { ok: false, reason: "not_found" } : failed;
  });
}

export function updateChoreRow<T extends ChoreTable>(table: T, id: string, patch: ChorePatches[T], signal: AbortSignal): Promise<ChoreResult<ChoreTables[T]>> {
  return guarded(async () => {
    const name: ChoreTable = table;
    const { data, error } = await getSupabase().from(name).update(toColumns(patch) as never).eq("id", id).select().abortSignal(signal);
    if (error) return failed;
    return data.length > 0 ? { ok: true, value: toChoreRow(table, data[0]) } : { ok: false, reason: "not_found" };
  });
}

/** 0 行でも ok(もう無い)。やることの記録は、外部キーの cascade で消える */
export function deleteChoreRow(table: ChoreTable, id: string, signal: AbortSignal): Promise<ChoreResult<null>> {
  return guarded(async () => {
    const { error } = await getSupabase().from(table).delete().eq("id", id).abortSignal(signal);
    return error ? failed : { ok: true, value: null };
  });
}
