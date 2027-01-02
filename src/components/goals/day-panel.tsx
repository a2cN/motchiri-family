"use client";

import { useState } from "react";
import { BackIcon, NextIcon } from "@/components/stock/icons";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { addDays, monthOf, signed, targetFor, totalText } from "@/modules/goals/logic";
import { logKey, type Calendar, type Log, type Stamp } from "@/modules/goals/types";
import { cn } from "cn";
import { useBurst } from "./effects";
import { useRecords } from "./hooks";
import { dayLabel } from "./month-view";
import { progressOf, useGoals } from "./provider";

/** 終わった月の結果が変わった知らせ。閉じるまで残す(AC-21) */
export function NoticeCard() {
  const { notices, dismissNotice } = useGoals();
  if (notices.length === 0) return null;
  return (
    <div className="sticky top-0 z-10">
      {notices.map((n) => (
        <div key={n.month} role="status" className="mt-1 mb-2.5 flex min-h-14 items-center gap-2 rounded-field bg-secondary py-2 pr-1 pl-3.5">
          <div className="min-w-0 flex-1">
            <b className="block type-section">{n.title}</b>
            <small className="block text-xs text-muted-foreground">{n.detail}</small>
          </div>
          <Button type="button" variant="ghost" size="icon" aria-label="知らせを閉じる" onClick={() => dismissNotice(n)}>×</Button>
        </div>
      ))}
    </div>
  );
}

/** 長い名前は、( の前で折る */
function StampName({ name }: { name: string }) {
  const at = name.search(/[((]/);
  return (
    <span className="break-words break-keep">
      {at > 0 ? (
        <>
          {name.slice(0, at)}
          <span className="inline-block">{name.slice(at)}</span>
        </>
      ) : (
        name
      )}
    </span>
  );
}

function StampPad({ stamps, disabled, onPress }: { stamps: Stamp[]; disabled: boolean; onPress: (s: Stamp, at: Element) => void }) {
  if (stamps.length === 0) return <p className="py-2.5 text-sm text-muted-foreground">スタンプがありません。⋯ の「カレンダーの設定」で足せます。</p>;
  return (
    <>
      {([["加点", 1], ["減点", -1]] as const).map(([label, sign]) => {
        const list = stamps.filter((s) => s.points * sign > 0);
        return (
          list.length > 0 && (
            <div key={label}>
              <h4 className="mx-0.5 mt-2.5 mb-1.5 type-note font-strong text-muted-foreground">{label}</h4>
              <div role="group" aria-label={label} className="grid grid-cols-3 gap-2 md:grid-cols-6 lg:grid-cols-3">
                {list.map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    aria-label={`${s.name} ${signed(s.points)}`}
                    aria-disabled={disabled || undefined}
                    onClick={(e) => !disabled && onPress(s, e.currentTarget)}
                    className="flex min-h-20.5 min-w-0 flex-col items-center rounded-lg bg-muted px-1 py-1.5 text-center text-xs leading-tight outline-none select-none focus-visible:outline-2 focus-visible:outline-ring active:scale-95"
                  >
                    <span aria-hidden="true" className="leading-tight" style={{ fontSize: 25 }}>{s.emoji}</span>
                    <span className="flex flex-1 items-center">
                      <StampName name={s.name} />
                    </span>
                    <b className="text-sm font-strong">{signed(s.points)}</b>
                  </button>
                ))}
              </div>
            </div>
          )
        );
      })}
    </>
  );
}

function LogRow({ log, stamp, own, open, onToggle }: { log: Log; stamp: Stamp | undefined; own: boolean; open: boolean; onToggle: () => void }) {
  const { remove, memo } = useRecords();
  const [text, setText] = useState(log.memo);
  const body = (
    <>
      <span aria-hidden="true" className="w-7 text-center" style={{ fontSize: 22 }}>{stamp?.emoji}</span>
      <span className="min-w-0 flex-1 break-words">
        {stamp?.name}
        {log.memo && !open && <small className="block text-xs text-muted-foreground">{log.memo}</small>}
      </span>
      <b className="font-strong">{signed(log.points)}</b>
    </>
  );
  const row = "flex min-h-12.5 w-full items-center gap-2.5 text-left";
  return (
    <li className="border-t border-border">
      {own ? (
        <button type="button" aria-expanded={open} onClick={() => { setText(log.memo); onToggle(); }} className={cn(row, "press outline-none focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring")}>
          {body}
        </button>
      ) : (
        <div className={row}>{body}</div>
      )}
      {own && open && (
        <div className="pb-2.5 pl-9.5">
          <Input aria-label="メモ" placeholder="メモ" maxLength={500} value={text} onChange={(e) => setText(e.target.value)} onBlur={() => memo(log, text.trim())} onKeyDown={(e) => e.key === "Enter" && !e.nativeEvent.isComposing && e.currentTarget.blur()} />
          <Button type="button" variant="danger" size="text" className="mt-1 -ml-2" onClick={() => void remove(log)}>
            この記録を消す
          </Button>
        </div>
      )}
    </li>
  );
}

/** その日の面。month = 見出しの右に月の合計も出す(スマホの下から出る面) */
export function DayPanel({ calendar, month: withMonth = false }: { calendar: Calendar; month?: boolean }) {
  const { data, today, day, setDay, userId, logsReady } = useGoals();
  const { press } = useRecords();
  const { burst, layer } = useBurst();
  const [open, setOpen] = useState<string | null>(null);
  const own = calendar.ownerId === userId;
  const month = monthOf(day);
  const logs = (data.logs[logKey(calendar.id, month)] ?? []).filter((l) => l.day === day);
  const stamps = data.stamps.filter((s) => s.calendarId === calendar.id);
  const progress = progressOf(data, calendar, today);
  return (
    <section aria-label="その日の記録">
      <header className="flex min-h-11 items-center">
        <Button type="button" variant="ghost" size="icon" aria-label="前の日" onClick={() => setDay(addDays(day, -1))}>
          <BackIcon />
        </Button>
        <h3 className="text-lg font-strong">{dayLabel(day)}</h3>
        <Button type="button" variant="ghost" size="icon" aria-label="次の日" disabled={day >= today} onClick={() => setDay(addDays(day, 1))}>
          <NextIcon />
        </Button>
        <span className="ml-auto text-right text-sm leading-tight text-muted-foreground">
          <b data-testid="day-total" className="text-base font-strong text-foreground">{signed(logs.reduce((n, l) => n + l.points, 0))}点</b>
          {withMonth && (
            <>
              <br />
              <span data-testid="sheet-month">{Number(month.slice(5))}月 {totalText(progress.totals[month] ?? 0)} / {targetFor(progress.targets, month)}点</span>
            </>
          )}
        </span>
      </header>
      {own && (
        <StampPad
          stamps={stamps.filter((s) => !s.deleted)}
          disabled={!logsReady}
          onPress={(s, at) => {
            burst(s, at);
            void press(s, day);
          }}
        />
      )}
      <h4 className="mx-0.5 mt-2.5 mb-1.5 type-note font-strong text-muted-foreground">この日の記録</h4>
      {!logsReady ? (
        <p className="py-2.5 text-sm text-muted-foreground">読み込んでいます…</p>
      ) : logs.length === 0 ? (
        <p className="py-2.5 text-sm text-muted-foreground">まだありません。</p>
      ) : (
        <ul aria-label="この日の記録">
          {logs.map((l) => (
            <LogRow key={l.id} log={l} stamp={stamps.find((s) => s.id === l.stampId)} own={own} open={open === l.id} onToggle={() => setOpen(open === l.id ? null : l.id)} />
          ))}
        </ul>
      )}
      {layer}
    </section>
  );
}
