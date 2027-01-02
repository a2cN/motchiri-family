"use client";

import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { useAuth } from "@/components/auth/auth-context";
import { MSG_OFFLINE, notify } from "@/components/stock/bits";
import { StockToaster } from "@/components/stock/frame";
import { fetchGoals, type LogView } from "@/lib/supabase/goals";
import { subscribeTables } from "@/lib/supabase/realtime";
import { monthOf, pickCalendar, streak, targetFor, type Totals } from "@/modules/goals/logic";
import { logKey, type Calendar, type GoalData, type Log } from "@/modules/goals/types";
import { todayInJst } from "@/modules/stock/dates";

// がんばるの画面のデータ。書いたあとと相手の変更の知らせで読み直す。電波があるときだけ書ける(spec §2.8)。
const TABLES = ["goal_calendar", "stamp", "stamp_log", "monthly_target"];
const EMPTY: GoalData = { calendars: [], stamps: [], targets: {}, totals: {}, logs: {} };
const FAILED = "保存できませんでした。電波のよい場所で、もう一度お試しください。";
const LAST = "goals.calendar";

type Patch = (logs: Log[]) => Log[];
export type Act = {
  run: () => Promise<boolean>;
  /** 保存を待たずに記録の見た目を変える。失敗したら元に戻る。2回当てても同じ結果にする */
  patch?: { key: string; apply: Patch };
  /** 同じ queue の操作は、押した順に送る(足す前に消す要求が届かないように) */
  queue?: string;
  onFail?: (message: string) => void;
};
export type Notice = { calendarId: string; month: string; title: string; detail: string };
export type Party = { calendarId: string; total: number; target: number };

type Value = {
  householdId: string;
  userId: string;
  today: string;
  data: GoalData;
  load: "loading" | "ready" | "error";
  offline: boolean;
  reload: () => Promise<boolean>;
  act: (a: Act) => Promise<boolean>;
  /** 表示中のカレンダー(前回見たもの。AC-18) */
  calendar: Calendar | null;
  select: (id: string) => void;
  /** 選んでいる日。表示する月はこの日の月 */
  day: string;
  setDay: (day: string) => void;
  /** 表示中のカレンダーの知らせ。閉じるまで残る(AC-21) */
  notices: Notice[];
  /** 同じカレンダーの同じ月の知らせは、新しいものに替える */
  addNotice: (n: Notice) => void;
  dismissNotice: (n: Notice) => void;
  /** 今の時点のデータ。画面から消えた行の「元に戻す」も、古いデータで判定しないように */
  latest: () => GoalData;
  /** 表示中の月の記録を読み終えたか。読み終えるまで押せない(合計が分からないまま判定しない) */
  logsReady: boolean;
  party: Party | null;
  setParty: (p: Party | null) => void;
};
const Context = createContext<Value | null>(null);

export const totalsOf = (data: GoalData, calendarId: string): Totals =>
  Object.fromEntries(Object.entries(data.totals[calendarId] ?? {}).map(([m, t]) => [m, t.total]));
export const recordsOf = (data: GoalData, calendarId: string) => Object.values(data.totals[calendarId] ?? {}).reduce((n, t) => n + t.records, 0);
export const progressOf = (data: GoalData, calendar: Calendar, today: string) => ({
  created: calendar.createdMonth,
  now: monthOf(today),
  targets: data.targets[calendar.id] ?? [],
  totals: totalsOf(data, calendar.id),
});
/** 一覧の行の「今月 N / M点・連続達成 Nカ月」 */
export function summaryOf(data: GoalData, calendar: Calendar, today: string) {
  const p = progressOf(data, calendar, today);
  return { total: p.totals[p.now] ?? 0, target: targetFor(p.targets, p.now), streak: streak(p) };
}

function subscribeNothing() {
  return () => undefined;
}
const readLast = () => (typeof window === "undefined" ? null : window.localStorage.getItem(LAST));

export function GoalsProvider({ children }: { children: React.ReactNode }) {
  const { householdId: household, userId: user } = useAuth();
  const householdId = household ?? "";
  const userId = user ?? "";
  const stored = useSyncExternalStore(subscribeNothing, readLast, () => null);
  const [picked, setPicked] = useState<string | null>(null);
  const today = todayInJst();
  const [chosen, setDay] = useState<string | null>(null);
  const day = chosen ?? today;
  const [server, setServer] = useState<GoalData>(EMPTY);
  const [patches, setPatches] = useState<{ key: string; apply: Patch }[]>([]);
  const [load, setLoad] = useState<Value["load"]>("loading");
  const [offline, setOffline] = useState(false);
  const [allNotices, setNotices] = useState<Notice[]>([]);
  const [party, setParty] = useState<Party | null>(null);
  const seq = useRef(0);
  const running = useRef(new Map<string, Promise<boolean>>());

  // 読んだ記録がある月は、view の合計ではなく手元の記録で合計を出す(押した分がすぐ出る)
  const calendarId = pickCalendar(server.calendars, userId, picked ?? stored);
  const month = monthOf(day);
  const key = calendarId ? logKey(calendarId, month) : null;
  const data = useMemo(() => {
    if (!key || !calendarId) return server;
    const known = server.logs[key];
    const logs = patches.filter((p) => p.key === key).reduce((l, p) => p.apply(l), known ?? []);
    if (!known) return server;
    const total = { total: logs.reduce((n, l) => n + l.points, 0), records: logs.length };
    return { ...server, logs: { ...server.logs, [key]: logs }, totals: { ...server.totals, [calendarId]: { ...server.totals[calendarId], [month]: total } } };
  }, [server, patches, key, calendarId, month]);

  const current = useRef(data);
  useLayoutEffect(() => {
    current.current = data;
  }, [data]);
  const latest = useCallback(() => current.current, []);
  const logsReady = key !== null && server.logs[key] !== undefined;
  const notices = useMemo(() => allNotices.filter((n) => n.calendarId === calendarId), [allNotices, calendarId]);
  const addNotice = useCallback((n: Notice) => setNotices((all) => [...all.filter((x) => x.calendarId !== n.calendarId || x.month !== n.month), n]), []);
  const dismissNotice = useCallback((n: Notice) => setNotices((all) => all.filter((x) => x !== n)), []);

  const view = useRef<LogView | null>(null);
  const reload = useCallback(async () => {
    const mine = ++seq.current;
    const asked = view.current;
    const r = await fetchGoals(asked);
    if (mine !== seq.current) return true; // あとから始めた読み込みが勝つ
    if (!r) {
      setLoad((l) => (l === "ready" ? l : "error"));
      return false;
    }
    setServer((s) => ({ ...r, logs: { ...s.logs, ...r.logs } }));
    setLoad("ready");
    return true;
  }, []);

  // 表示する月が変わったら、その月の記録を読む
  useEffect(() => {
    view.current = calendarId ? { calendarId, month } : null;
    if (householdId) void reload();
  }, [householdId, calendarId, month, reload]);

  useEffect(() => {
    if (!householdId) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const soon = () => {
      clearTimeout(timer);
      timer = setTimeout(() => void reload(), 150);
    };
    const net = () => {
      setOffline(!navigator.onLine);
      if (navigator.onLine) soon();
    };
    const first = setTimeout(net, 0);
    const off = subscribeTables(householdId, TABLES, soon, (s) => s === "subscribed" && soon());
    window.addEventListener("online", net);
    window.addEventListener("offline", net);
    return () => {
      clearTimeout(timer);
      clearTimeout(first);
      off();
      window.removeEventListener("online", net);
      window.removeEventListener("offline", net);
    };
  }, [householdId, reload]);

  const select = useCallback((id: string) => {
    window.localStorage.setItem(LAST, id);
    setPicked(id);
    setDay(null);
  }, []);
  // 開いたカレンダーを覚える
  useEffect(() => {
    if (calendarId) window.localStorage.setItem(LAST, calendarId);
  }, [calendarId]);

  const act = useCallback(
    async ({ run, patch, queue, onFail = notify }: Act) => {
      if (!navigator.onLine) {
        onFail(MSG_OFFLINE);
        return false;
      }
      if (patch) setPatches((p) => [...p, patch]);
      const before = queue ? running.current.get(queue) : undefined;
      const sent = before ? before.then(run) : run();
      if (queue) running.current.set(queue, sent);
      const ok = await sent;
      if (queue && running.current.get(queue) === sent) running.current.delete(queue);
      if (!ok) onFail(FAILED);
      else if (patch) setServer((s) => (s.logs[patch.key] ? { ...s, logs: { ...s.logs, [patch.key]: patch.apply(s.logs[patch.key]) } } : s));
      if (patch) setPatches((p) => p.filter((x) => x !== patch));
      await reload();
      return ok;
    },
    [reload],
  );

  const calendar = data.calendars.find((c) => c.id === calendarId) ?? null;
  const value = useMemo(
    () => ({ householdId, userId, today, data, load, offline, reload, act, calendar, select, day, setDay, notices, addNotice, dismissNotice, latest, logsReady, party, setParty }),
    [householdId, userId, today, data, load, offline, reload, act, calendar, select, day, notices, addNotice, dismissNotice, latest, logsReady, party],
  );
  return (
    <Context.Provider value={value}>
      {children}
      <StockToaster />
    </Context.Provider>
  );
}

export function useGoals(): Value {
  const v = useContext(Context);
  if (!v) throw new Error("useGoals は GoalsProvider の中でだけ使える");
  return v;
}
