"use client";

import Link from "next/link";
import { BackIcon, PlusIcon } from "@/components/stock/icons";
import { loadStateBody, OfflineCard } from "@/components/stock/bits";
import { useAfterDelay } from "@/components/stock/stock-provider";
import type { Calendar } from "@/modules/goals/types";
import { cn } from "cn";
import { useGoals } from "./provider";

// がんばるの画面の枠(正典 docs/design/point-calendar/)。画面は /goals/ の1つで、?v= で切り替える。
// iPad 横は左の帯にカレンダーの一覧。
export const HREF = { cal: "/goals/", new: "/goals/?v=new", set: "/goals/?v=set", past: "/goals/?v=past", stamp: (id: string) => `/goals/?v=stamp&s=${id}` };

export const liveCalendars = (calendars: Calendar[], userId: string, own: boolean) => calendars.filter((c) => !c.archivedAt && (c.ownerId === userId) === own);

function Sidebar({ current, onPick }: { current: string | null; onPick: (id: string) => void }) {
  const { data, userId } = useGoals();
  const item = "press flex min-h-11 w-full items-center gap-2 rounded-control px-3 text-left text-base no-underline";
  const label = "mx-3 mt-4 mb-0.5 type-note font-strong text-muted-foreground";
  const list = (own: boolean) =>
    liveCalendars(data.calendars, userId, own).map((c) => (
      <button key={c.id} type="button" aria-current={c.id === current ? "page" : undefined} onClick={() => onPick(c.id)} className={cn(item, c.id === current && "bg-primary font-strong text-primary-foreground")}>
        <span className="min-w-0 break-words">{c.name}</span>
      </button>
    ));
  return (
    <nav aria-label="カレンダー" className="fixed inset-y-0 left-0 hidden w-58 flex-col overflow-y-auto border-r border-border bg-grouped px-3.5 pt-safe-top pb-safe lg:flex">
      <Link href="/" className="press mt-6 inline-flex h-11 w-fit shrink-0 items-center gap-0.5 pr-2.5 text-base text-accent-strong no-underline">
        <BackIcon />
        トップ
      </Link>
      <div className="mx-3 mt-2 text-xl font-heading">がんばる</div>
      <div className={label}>自分</div>
      {list(true)}
      <Link href={HREF.new} className={cn(item, "text-accent-strong")}>
        <PlusIcon />
        新しいカレンダー
      </Link>
      <div className={label}>家族</div>
      {list(false)}
      <div className={label}>そのほか</div>
      <Link href={HREF.past} className={cn(item, "text-foreground")}>過去のカレンダー</Link>
    </nav>
  );
}

export function GoalsFrame({
  back, actions, grouped = false, narrow = false, onPick, children,
}: {
  /** 「‹」の行き先。top = がんばるの最初の画面(iPad 横では左の帯が受け持つので出さない) */
  back: { href: string; label: string; top?: boolean };
  actions?: React.ReactNode;
  grouped?: boolean;
  narrow?: boolean;
  onPick: (id: string) => void;
  children: React.ReactNode;
}) {
  const { load, offline, reload, calendar } = useGoals();
  const slow = useAfterDelay(load === "loading", 1000);
  return (
    <div data-surface={grouped ? "grouped" : "plain"} className={cn("flex min-h-dvh flex-1 flex-col lg:pl-58", grouped ? "bg-grouped" : "bg-background")}>
      <Sidebar current={calendar?.id ?? null} onPick={onPick} />
      <div className={cn("mx-auto w-full flex-1 px-3 pt-safe-top pb-safe md:px-6", narrow ? "max-w-[712px]" : "max-w-5xl")}>
        <header className="flex h-11 items-center justify-between md:mt-3">
          <Link href={back.href} className={cn("press inline-flex h-11 min-w-11 items-center gap-0.5 pr-2.5 text-base text-accent-strong no-underline", back.top && "lg:invisible")}>
            <BackIcon />
            {back.label}
          </Link>
          {actions}
        </header>
        <main>
          {load !== "ready" ? (
            (load === "error" || slow) && loadStateBody({ load, offline, noun: "カレンダー", onRetry: () => void reload(), className: "mt-4" })
          ) : (
            <>
              {offline && <OfflineCard subject="カレンダー" className="mt-3" />}
              {children}
            </>
          )}
        </main>
      </div>
    </div>
  );
}
