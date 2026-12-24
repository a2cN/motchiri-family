"use client";

import { shoppingListHref } from "@/modules/stock/routes";
import { cn } from "cn";
import { MSG_OFFLINE, OfflineCard, loadStateBody, notify } from "./bits";
import { Card } from "./card";
import { Frame } from "./frame";
import { SortHandle, sortStyle, useSort } from "./sort-handle";
import { useStock } from "./stock-provider";

// ジャンルの並び順(docs/design/stock-route/ OD-stock-route-03・09)。世帯で1つ。つまみで動かすと、その場で保存する。
// 日用品は「日用品」の1行(中のジャンルは分けない)。

export function GenreOrderView() {
  const { store, snapshot } = useStock();
  const { load, connection } = snapshot;
  const offline = connection === "offline";
  const { sorting, start } = useSort();
  const frame = { back: "list", backHref: shoppingListHref(), active: "shopping-list", title: "ジャンルの並び順", widthClass: "max-w-[40rem]" } as const;

  const state = loadStateBody({ load, offline, noun: "ジャンル", onRetry: () => store.reload(), className: "mt-4" });
  if (state !== null) return <Frame {...frame}>{state}</Frame>;

  const rows = snapshot.genreGroups.flatMap((g) => (g.id === null ? [] : [{ id: g.id, name: g.name }]));
  const move = (id: string, to: number) => (offline ? notify(MSG_OFFLINE) : store.moveGenre(id, to));

  return (
    <Frame {...frame}>
      <p className="text-base text-muted-foreground">買い物リストは、この順に並びます。</p>
      {offline && <OfflineCard className="mt-4" subject="並び順" />}
      <Card as="section" className="mt-4 py-1 md:py-1">
        <ul className="relative">
          {rows.map((g, i) => {
            const s = sortStyle(sorting, g.id, i, true);
            return (
              <li key={g.id} data-genre={g.name} className={cn("relative border-t border-border bg-card first:border-t-0", s.className)} style={s.style}>
                <div className="flex min-h-13 items-center justify-between gap-3">
                  <span className="min-w-0 text-lg font-strong break-words">{g.name}</span>
                  <SortHandle
                    name={g.name}
                    onLift={(e) => start(e, g.id, { onDrop: (from, to) => to !== from && move(g.id, to) })}
                    onStep={(delta) => move(g.id, i + delta)}
                  />
                </div>
              </li>
            );
          })}
        </ul>
      </Card>
    </Frame>
  );
}
