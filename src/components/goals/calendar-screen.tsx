"use client";

import { Dialog } from "@base-ui/react/dialog";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { ActionMenu } from "@/components/stock/action-menu";
import { DownIcon, NextIcon, PlusIcon } from "@/components/stock/icons";
import { Button, buttonVariants } from "@/components/ui/button";
import { BottomSheet } from "@/components/ui/bottom-sheet";
import { totalText } from "@/modules/goals/logic";
import type { Calendar } from "@/modules/goals/types";
import { cn } from "cn";
import { DayPanel, NoticeCard } from "./day-panel";
import { PartyDialog } from "./effects";
import { GoalsFrame, HREF, liveCalendars } from "./frame";
import { useSize } from "./hooks";
import { dayLabel, MonthView } from "./month-view";
import { summaryOf, useGoals } from "./provider";

const ROW = "press flex min-h-15 w-full items-center gap-2.5 border-t border-border px-0.5 py-2 text-left no-underline outline-none focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring";
const LABEL = "mx-0.5 mt-2.5 mb-1.5 type-note font-strong text-muted-foreground";

/** カレンダーの一覧(切り替えと、1つも無いとき) */
function CalendarRows({ own, current, onPick }: { own: boolean; current?: string; onPick: (id: string) => void }) {
  const { data, userId, today } = useGoals();
  const list = liveCalendars(data.calendars, userId, own);
  if (list.length === 0) return <p className="py-2.5 text-sm text-muted-foreground">まだありません。</p>;
  return (
    <ul>
      {list.map((c) => {
        const s = summaryOf(data, c, today);
        return (
          <li key={c.id}>
            <button type="button" aria-current={c.id === current ? "true" : undefined} onClick={() => onPick(c.id)} className={ROW}>
              <span className="min-w-0 flex-1 break-words">
                {c.name}
                <small className="block type-note text-muted-foreground">今月 {totalText(s.total)} / {s.target}点・連続達成 {s.streak}カ月</small>
              </span>
              {c.id === current ? <span className="font-strong text-accent-strong">表示中</span> : <NextIcon className="text-muted-foreground" />}
            </button>
          </li>
        );
      })}
    </ul>
  );
}

function Empty() {
  const { data, userId, select } = useGoals();
  return (
    <>
      <section className="px-5 pt-20 pb-6 text-center">
        <div aria-hidden="true" className="leading-tight" style={{ fontSize: 72 }}>💮</div>
        <h1 className="mt-4 text-lg font-strong">カレンダーを作りましょう</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          自分で決めた目標に向けて、
          <br />
          スタンプで点を集めます。
        </p>
        <Link href={HREF.new} className={cn(buttonVariants(), "mt-4.5")}>カレンダーを作る</Link>
      </section>
      {liveCalendars(data.calendars, userId, false).length > 0 && (
        <div className="px-2">
          <h2 className={LABEL}>家族のカレンダー</h2>
          <CalendarRows own={false} onPick={select} />
        </div>
      )}
    </>
  );
}

/** スマホの、その日の下から出る面。高さは記録が増えても変えない(続けて押すときにスタンプがずれない) */
function DaySheet({ calendar, open, onClose }: { calendar: Calendar; open: boolean; onClose: () => void }) {
  const { day } = useGoals();
  return (
    <Dialog.Root
      open={open}
      onOpenChange={(next, details) => {
        if (next) return;
        // 下の知らせの「元に戻す」を押しても、面は閉じない
        const target = details.event.target;
        if (details.reason === "outside-press" && target instanceof Element && target.closest("[data-sonner-toaster]")) return details.cancel();
        onClose();
      }}
    >
      <Dialog.Portal>
        <Dialog.Backdrop className="fixed inset-0 z-40 bg-overlay" />
        <Dialog.Popup initialFocus={false} className="fixed inset-x-0 bottom-0 z-50 mx-auto h-[86dvh] w-full max-w-140 overflow-y-auto overscroll-contain rounded-t-lg bg-popover px-4 pt-1.5 pb-safe text-popover-foreground shadow-menu outline-none">
          <Dialog.Title className="sr-only">{dayLabel(day)}</Dialog.Title>
          <div className="-mr-2 flex justify-end">
            <Dialog.Close render={<Button type="button" variant="ghost" size="text" />}>閉じる</Dialog.Close>
          </div>
          <NoticeCard />
          <DayPanel calendar={calendar} month />
          <PartyDialog />
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

export function CalendarScreen() {
  const { data, calendar, userId, select, setDay, load } = useGoals();
  const router = useRouter();
  const size = useSize();
  const [sheet, setSheet] = useState<"day" | "switch" | null>(null);
  const own = calendar?.ownerId === userId;
  const pick = (id: string) => {
    select(id);
    setSheet(null);
  };
  const phone = size === "ph";
  return (
    <GoalsFrame
      back={{ href: "/", label: "トップ", top: true }}
      onPick={pick}
      actions={
        load === "ready" && calendar && own ? (
          <ActionMenu label="その他" actions={[{ label: "カレンダーの設定", onSelect: () => router.push(HREF.set) }, { label: "過去のカレンダー", onSelect: () => router.push(HREF.past) }]} />
        ) : undefined
      }
    >
      {!calendar ? (
        <Empty />
      ) : (
        <>
          <h1 className="px-2 type-title">
            {size === "pl" ? (
              <span className="flex min-h-11 items-center break-all">{calendar.name}</span>
            ) : (
              <button type="button" aria-label={`${calendar.name}。カレンダーを切り替える`} onClick={() => setSheet("switch")} className="press flex min-h-11 items-center gap-0.5 text-left break-all outline-none focus-visible:outline-2 focus-visible:outline-ring">
                {calendar.name}
                <DownIcon className="size-6 text-accent-strong" />
              </button>
            )}
          </h1>
          {!own && <p className="mx-2 mb-1.5 text-sm text-muted-foreground">家族のカレンダー</p>}
          {!(phone && sheet === "day") && <NoticeCard />}
          <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_340px] lg:items-start">
            <MonthView
              key={calendar.id}
              calendar={calendar}
              cap={size === "pv" ? 6 : 4}
              pressed={!phone}
              onDay={(d) => {
                setDay(d);
                if (phone) setSheet("day");
              }}
            />
            {!phone && (
              <div className="border-t border-border pt-2 lg:border-t-0 lg:border-l lg:pt-0 lg:pl-5">
                <DayPanel key={calendar.id} calendar={calendar} />
              </div>
            )}
          </div>
          {phone && <DaySheet calendar={calendar} open={sheet === "day"} onClose={() => setSheet(null)} />}
          {!(phone && sheet === "day") && <PartyDialog />}
        </>
      )}
      <BottomSheet title="カレンダー" open={sheet === "switch"} onClose={() => setSheet(null)}>
        <h3 className={LABEL}>自分のカレンダー</h3>
        <CalendarRows own current={calendar?.id} onPick={pick} />
        <Link href={HREF.new} className={cn(ROW, "text-accent-strong")}>
          <PlusIcon />
          新しいカレンダー
        </Link>
        {liveCalendars(data.calendars, userId, false).length > 0 && (
          <>
            <h3 className={LABEL}>家族のカレンダー</h3>
            <CalendarRows own={false} current={calendar?.id} onPick={pick} />
          </>
        )}
      </BottomSheet>
    </GoalsFrame>
  );
}
