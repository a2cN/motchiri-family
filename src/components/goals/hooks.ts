"use client";

import { useSyncExternalStore } from "react";
import { notify } from "@/components/stock/bits";
import { addLog, claimCelebration, setLogDeleted, setLogMemo } from "@/lib/supabase/goals";
import { isFuture, judgeChange, monthOf, shouldCelebrate, targetFor } from "@/modules/goals/logic";
import { logKey, type Log, type Stamp } from "@/modules/goals/types";
import { progressOf, useGoals } from "./provider";

/** ph = スマホ、pv = iPad 縦、pl = iPad 横(frame.tsx と同じ区切り) */
export type Size = "ph" | "pv" | "pl";
const QUERIES = ["(min-width: 48rem)", "(min-width: 64rem)"];
const subscribe = (on: () => void) => {
  const lists = QUERIES.map((q) => window.matchMedia(q));
  lists.forEach((l) => l.addEventListener("change", on));
  return () => lists.forEach((l) => l.removeEventListener("change", on));
};
const size = (): Size => (window.matchMedia(QUERIES[1]).matches ? "pl" : window.matchMedia(QUERIES[0]).matches ? "pv" : "ph");
export const useSize = () => useSyncExternalStore(subscribe, size, () => "ph" as const);

/** 記録を足す・消す・戻す。終わった月の結果が変われば知らせ、初めて目標に届けばお祝いを出す */
export function useRecords() {
  const goals = useGoals();
  const { householdId, calendar, today, act, latest, addNotice, setParty } = goals;
  const judge = (day: string, delta: number) => {
    if (!calendar) return null;
    const month = monthOf(day);
    const change = judgeChange(progressOf(latest(), calendar, today), month, delta);
    return change && { calendarId: calendar.id, month, ...change };
  };

  const press = async (stamp: Stamp, day: string) => {
    if (!calendar || isFuture(day, today)) return;
    const id = crypto.randomUUID();
    const month = monthOf(day);
    const progress = progressOf(latest(), calendar, today);
    const notice = judge(day, stamp.points);
    const totalAfter = (progress.totals[month] ?? 0) + stamp.points;
    const target = targetFor(progress.targets, month);
    const log: Log = { id, stampId: stamp.id, day, points: stamp.points, memo: "" };
    const ok = await act({
      queue: id,
      run: () => addLog(householdId, calendar.id, id, stamp.id, day),
      patch: { key: logKey(calendar.id, month), apply: (l) => (l.some((x) => x.id === id) ? l : [...l, log]) },
    });
    if (!ok) return;
    if (notice) addNotice(notice);
    if (shouldCelebrate({ month, now: progress.now, points: stamp.points, totalAfter, target, celebrated: calendar.celebratedMonth }) && (await claimCelebration(calendar.id, month))) {
      setParty({ calendarId: calendar.id, total: totalAfter, target });
    }
  };

  const setDeleted = async (log: Log, deleted: boolean) => {
    if (!calendar) return false;
    const notice = judge(log.day, deleted ? -log.points : log.points);
    const ok = await act({
      queue: log.id,
      run: () => setLogDeleted(log.id, deleted),
      patch: {
        key: logKey(calendar.id, monthOf(log.day)),
        apply: (l) => (deleted ? l.filter((x) => x.id !== log.id) : l.some((x) => x.id === log.id) ? l : [...l, log]),
      },
    });
    if (ok && notice) addNotice(notice);
    return ok;
  };

  const remove = async (log: Log) => {
    if (await setDeleted(log, true)) notify("記録を消しました", { label: "元に戻す", onClick: () => void setDeleted(log, false) });
  };

  const memo = (log: Log, text: string) => {
    if (!calendar || text === log.memo) return;
    void act({
      queue: log.id,
      run: () => setLogMemo(log.id, text),
      patch: { key: logKey(calendar.id, monthOf(log.day)), apply: (l) => l.map((x) => (x.id === log.id ? { ...x, memo: text } : x)) },
    });
  };
  return { press, remove, memo };
}
