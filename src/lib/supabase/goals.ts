import { getSupabase } from "./client";
import type { Target } from "@/modules/goals/logic";
import { logKey, type GoalData, type Log, type StampInput } from "@/modules/goals/types";
import { addMonths } from "@/modules/goals/logic";
import { todayInJst } from "@/modules/stock/dates";

// がんばるのデータの読み書き(ADR 0019)。失敗はエラーの中身を画面に出さず、false / null で返す。
type Reply<T> = { data: T; error: unknown };
async function reply<T>(run: PromiseLike<Reply<T>>): Promise<{ data: T } | null> {
  try {
    const { data, error } = await run;
    return error ? null : { data };
  } catch {
    return null;
  }
}
const done = async (run: PromiseLike<Reply<unknown>>) => (await reply(run)) !== null;

export type LogView = { calendarId: string; month: string };

/** カレンダー・スタンプ・目標・月の合計と、指定した月の記録(記録は表示中の月だけ読む) */
export async function fetchGoals(view: LogView | null): Promise<GoalData | null> {
  const db = getSupabase();
  const [calendars, stamps, targets, totals, logs] = await Promise.all([
    reply(db.from("goal_calendar").select("id, owner_id, name, archived_at, celebrated_month, created_at").order("created_at")),
    reply(db.from("stamp").select("id, calendar_id, emoji, name, points, deleted_at").order("created_at")),
    reply(db.from("monthly_target").select("calendar_id, month, points").order("month")),
    reply(db.from("goal_month_total").select("calendar_id, month, total, records")),
    view ? fetchLogs(view) : Promise.resolve([] as Log[]),
  ]);
  if (!calendars || !stamps || !targets || !totals || !logs) return null;
  const data: GoalData = {
    calendars: (calendars.data ?? []).map((c) => ({
      id: c.id, ownerId: c.owner_id, name: c.name, archivedAt: c.archived_at,
      createdMonth: todayInJst(new Date(c.created_at)).slice(0, 7), celebratedMonth: c.celebrated_month?.slice(0, 7) ?? null,
    })),
    stamps: (stamps.data ?? []).map((s) => ({ id: s.id, calendarId: s.calendar_id, emoji: s.emoji, name: s.name, points: s.points, deleted: s.deleted_at !== null })),
    targets: {},
    totals: {},
    logs: view ? { [logKey(view.calendarId, view.month)]: logs } : {},
  };
  for (const t of targets.data ?? []) (data.targets[t.calendar_id] ??= [] as Target[]).push({ month: t.month.slice(0, 7), points: t.points });
  for (const t of totals.data ?? []) (data.totals[t.calendar_id!] ??= {})[t.month!.slice(0, 7)] = { total: t.total!, records: t.records! };
  return data;
}

async function fetchLogs({ calendarId, month }: LogView): Promise<Log[] | null> {
  const r = await reply(
    getSupabase().from("stamp_log").select("id, stamp_id, logged_on, points, memo")
      .eq("calendar_id", calendarId).gte("logged_on", `${month}-01`).lt("logged_on", `${addMonths(month, 1)}-01`)
      .is("deleted_at", null).order("created_at"),
  );
  return r && (r.data ?? []).map((l) => ({ id: l.id, stampId: l.stamp_id, day: l.logged_on, points: l.points, memo: l.memo }));
}

const mark = (deleted: boolean) => ({ deleted_at: deleted ? new Date().toISOString() : null });

// 点は DB の trigger がスタンプから写す(型の上で必須なので 0 を渡す)。返事だけ失われて押し直しても、同じ id なので2つにならない
export const addLog = (householdId: string, calendarId: string, id: string, stampId: string, day: string) =>
  done(getSupabase().from("stamp_log").upsert({ id, household_id: householdId, calendar_id: calendarId, stamp_id: stampId, logged_on: day, points: 0 }, { onConflict: "id", ignoreDuplicates: true }));
export const setLogDeleted = (id: string, deleted: boolean) => done(getSupabase().from("stamp_log").update(mark(deleted)).eq("id", id));
export const setLogMemo = (id: string, memo: string) => done(getSupabase().from("stamp_log").update({ memo }).eq("id", id));

export const createCalendar = (householdId: string, id: string, name: string, target: number, stamps: readonly StampInput[]) =>
  done(getSupabase().rpc("create_goal_calendar", { p_household_id: householdId, p_id: id, p_name: name, p_target: target, p_stamps: [...stamps] }));
export const renameCalendar = (id: string, name: string) => done(getSupabase().from("goal_calendar").update({ name }).eq("id", id));
export const setCalendarArchived = (id: string, archived: boolean) =>
  done(getSupabase().from("goal_calendar").update({ archived_at: archived ? new Date().toISOString() : null }).eq("id", id));
export const deleteCalendar = (id: string) => done(getSupabase().from("goal_calendar").delete().eq("id", id));
export const setTarget = (calendarId: string, points: number) => done(getSupabase().rpc("set_goal_target", { p_calendar_id: calendarId, p_points: points }));

export const saveStamp = (householdId: string, calendarId: string, id: string, s: StampInput, isNew: boolean) =>
  done(
    isNew
      ? getSupabase().from("stamp").upsert({ id, household_id: householdId, calendar_id: calendarId, ...s }, { onConflict: "id" })
      : getSupabase().from("stamp").update(s).eq("id", id),
  );
export const setStampDeleted = (id: string, deleted: boolean) => done(getSupabase().from("stamp").update(mark(deleted)).eq("id", id));

/** この月のお祝いを出すのがこの端末なら true(2台で届いても1回。ADR 0019 の 7) */
export async function claimCelebration(calendarId: string, month: string): Promise<boolean> {
  const day = `${month}-01`;
  const r = await reply(
    getSupabase().from("goal_calendar").update({ celebrated_month: day }).eq("id", calendarId).or(`celebrated_month.is.null,celebrated_month.lt.${day}`).select("id"),
  );
  return (r?.data?.length ?? 0) > 0;
}
