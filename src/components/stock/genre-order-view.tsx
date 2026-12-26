"use client";

import { genreEmoji } from "@/modules/stock/emoji";
import { shoppingListHref } from "@/modules/stock/routes";
import { cn } from "cn";
import { MSG_OFFLINE, OfflineCard, loadStateBody, notify } from "./bits";
import { Frame } from "./frame";
import { Pic } from "./icons";
import { SortHandle, sortStyle, useSort } from "./sort-handle";
import { useStock } from "./stock-provider";

// ジャンルの並び順(正典 docs/design/ui-refresh/。動きは OD-stock-route-03・09)。世帯で1つ。つまみで動かすと、その場で保存する。
// 日用品は「日用品」の1行(中のジャンルは分けない)。

export function GenreOrderView() {
  const { store, snapshot } = useStock();
  const { load, connection } = snapshot;
  const offline = connection === "offline";
  const { sorting, start } = useSort();
  const frame = { backHref: shoppingListHref(), active: "shopping-list", title: "ジャンルの並び順", lead: "買い物リストは、この順に並びます。", surface: "grouped" } as const;

  const state = loadStateBody({ load, offline, noun: "ジャンル", onRetry: () => store.reload(), className: "mt-4" });
  if (state !== null) return <Frame {...frame}>{state}</Frame>;

  const rows = snapshot.genreGroups.flatMap((g) => (g.id === null ? [] : [{ id: g.id, name: g.name }]));
  const move = (id: string, to: number) => (offline ? notify(MSG_OFFLINE) : store.moveGenre(id, to));

  return (
    <Frame {...frame} headerNote="自動で保存">
      {offline && <OfflineCard className="mt-3" subject="並び順" />}
      <ul className="relative mt-4 rounded-lg bg-card">
        {rows.map((g, i) => {
          const s = sortStyle(sorting, g.id, i, true);
          return (
            <li key={g.id} data-genre={g.name} className={cn("relative rounded-lg bg-card pl-4", s.className)} style={s.style}>
              <div className={cn("flex min-h-12 items-center border-border pr-3.5", i > 0 && "border-t")}>
                <Pic size="sm">{genreEmoji(g.name)}</Pic>
                <span className="ml-2.5 min-w-0 flex-1 text-base break-words">{g.name}</span>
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
    </Frame>
  );
}
