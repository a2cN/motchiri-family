"use client";

import { BackIcon, NextIcon } from "@/components/stock/icons";
import { Button } from "@/components/ui/button";
import { addDays, addMonths, dayPics, daysInMonth, monthName, monthOf, monthScore, signed, streak, targetFor, totalText, weekday } from "@/modules/goals/logic";
import { logKey, type Calendar, type Log } from "@/modules/goals/types";
import { cn } from "cn";
import { progressOf, useGoals } from "./provider";

const WEEKDAYS = [..."日月火水木金土"];
export const dayLabel = (day: string) => `${Number(day.slice(5, 7))}/${Number(day.slice(8))}(${WEEKDAYS[weekday(day)]})`;

/** 月の切り替え・合計・目標・連続達成 */
function Score({ calendar }: { calendar: Calendar }) {
  const { data, today, day, setDay } = useGoals();
  const progress = progressOf(data, calendar, today);
  const month = monthOf(day);
  const total = progress.totals[month] ?? 0;
  const target = targetFor(progress.targets, month);
  const score = monthScore({ month, now: progress.now, created: progress.created, total, target });
  const move = (n: number) => {
    const m = addMonths(month, n);
    setDay(m >= progress.now ? today : `${m}-${daysInMonth(m)}`);
  };
  return (
    <section aria-label="今の点" className="mx-1 mb-2.5">
      <div className="-mx-3 flex items-center">
        <Button type="button" variant="ghost" size="icon" aria-label="前の月" onClick={() => move(-1)}>
          <BackIcon />
        </Button>
        <h2 className="min-w-24 text-center text-base font-strong">{monthName(month, progress.now)}</h2>
        <Button type="button" variant="ghost" size="icon" aria-label="次の月" disabled={month >= progress.now} onClick={() => move(1)}>
          <NextIcon />
        </Button>
        {day !== today && (
          <Button type="button" variant="ghost" size="text" className="ml-auto" onClick={() => setDay(today)}>
            今日へ
          </Button>
        )}
      </div>
      <div className="flex flex-wrap items-baseline gap-1.5">
        <strong data-testid="total" className="goal-total">{totalText(total)}</strong>
        <span>/ {target}点</span>
        <span data-testid="state" className={cn("ml-auto text-sm font-strong", score.hit && "rounded-segment bg-primary px-2.5 py-0.5 text-primary-foreground")}>
          {score.label}
        </span>
      </div>
      <div aria-hidden="true" className="mt-2 mb-1.5 h-2.5 overflow-hidden rounded-full bg-muted">
        <div className="h-full rounded-full bg-accent-strong transition-[width] motion-reduce:transition-none" style={{ width: `${Math.max(0, Math.min(100, (total / target) * 100))}%` }} />
      </div>
      <div className="flex justify-between text-sm text-muted-foreground">
        <span>連続達成 {streak(progress)}カ月</span>
        {month === progress.now && <span>今月は残り{daysInMonth(month) - Number(today.slice(8))}日</span>}
      </div>
    </section>
  );
}

/** 月のマス。cap = 1日に出せる絵の数(iPad 縦は 6、ほかは 4) */
export function MonthView({ calendar, cap, pressed, onDay }: { calendar: Calendar; cap: number; pressed: boolean; onDay: (day: string) => void }) {
  const { data, today, day } = useGoals();
  const month = monthOf(day);
  const logs: Log[] = data.logs[logKey(calendar.id, month)] ?? [];
  const emoji = new Map(data.stamps.map((s) => [s.id, s.emoji]));
  const first = `${month}-01`;
  return (
    <div className="min-w-0">
      <Score calendar={calendar} />
      <div className="grid grid-cols-7 gap-0.5">
        {WEEKDAYS.map((w) => (
          <span key={w} aria-hidden="true" className="pb-1 text-center text-xs text-muted-foreground">{w}</span>
        ))}
        {Array.from({ length: weekday(first) }, (_, i) => (
          <span key={`blank-${i}`} />
        ))}
        {Array.from({ length: daysInMonth(month) }, (_, i) => {
          const d = addDays(first, i);
          const mine = logs.filter((l) => l.day === d);
          const sum = mine.reduce((n, l) => n + l.points, 0);
          const pics = dayPics(mine.map((l) => emoji.get(l.stampId) ?? ""), cap);
          return (
            <button
              key={d}
              type="button"
              disabled={d > today}
              aria-pressed={pressed && d === day}
              aria-label={`${dayLabel(d)} ${mine.length ? `${mine.length}件 ${signed(sum)}点` : "記録なし"}`}
              onClick={() => onDay(d)}
              className={cn(
                "press flex min-h-19.5 min-w-0 flex-col items-center rounded-control py-1 outline-none focus-visible:outline-2 focus-visible:outline-ring disabled:text-muted-foreground aria-pressed:inset-ring-2 aria-pressed:inset-ring-accent-strong md:min-h-22",
                mine.length > 0 && sum > 0 && "bg-secondary",
                mine.length > 0 && sum < 0 && "bg-muted",
              )}
            >
              <span className={cn("h-5 min-w-5 rounded-full px-1 text-xs leading-5", d === today && "bg-primary font-strong text-primary-foreground")}>{Number(d.slice(8))}</span>
              <span className="flex flex-1 flex-wrap goal-day-pics content-center justify-center">
                {/* 1行に2つ(iPad 縦は3つ) */}
                <span className="flex w-10 flex-wrap justify-center md:w-21 lg:w-14">
                  {pics.shown.map((p, n) => (
                    <span key={n} data-pic="" className="w-5 text-center md:w-7">{p}</span>
                  ))}
                  {pics.more > 0 && <span className="w-5 text-center text-xs font-strong text-muted-foreground md:w-7">+{pics.more}</span>}
                </span>
              </span>
              <span className="text-xs font-strong">{mine.length ? signed(sum) : " "}</span>
            </button>
          );
        })}
      </div>
      <div className="m-2 flex gap-4 text-xs text-muted-foreground">
        <span className="flex items-center gap-1.5"><i className="size-3.5 border border-border bg-secondary" style={{ borderRadius: 4 }} />プラスの日</span>
        <span className="flex items-center gap-1.5"><i className="size-3.5 border border-border bg-muted" style={{ borderRadius: 4 }} />マイナスの日</span>
      </div>
    </div>
  );
}
