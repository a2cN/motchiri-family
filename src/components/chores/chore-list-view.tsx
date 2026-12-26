"use client";

import Link from "next/link";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { EmptyState } from "@/components/stock/bits";
import { AddLink } from "@/components/stock/frame";
import { choreRows, dueParts, shortDate, type ChoreRow, type SortOrder } from "@/modules/chores/chores";
import { choreEditHref, choreNewHref } from "@/modules/chores/routes";
import type { Chore } from "@/modules/chores/types";
import { cn } from "cn";
import { ChoreFrame, useOnlineGuard } from "./bits";
import { useChores } from "./chores-provider";
import { DoneSheet } from "./done-sheet";

// やることの一覧(正典 docs/design/chores/ の 02・13・17)。1つの一覧で、期限の昇順・降順だけを切り替える(CH-F05)。
export function ChoreListView() {
  const { snapshot } = useChores();
  const { data, today } = snapshot;
  const [order, setOrder] = useState<SortOrder>("asc");
  const [doing, setDoing] = useState<Chore | null>(null);
  const guard = useOnlineGuard();
  return (
    <ChoreFrame active="chores" noun="やること" level="top" title="やること" actions={<AddLink href={choreNewHref} label="やることを追加" />}>
      {data.chores.length === 0 ? (
        <EmptyState pic="🧹" title="やることはまだありません">
          右上の ＋ から追加できます。
        </EmptyState>
      ) : (
        <>
          <ToggleGroup aria-label="並べ方" className="mt-1" value={[order]} onValueChange={(v) => v[0] && setOrder(v[0] as SortOrder)}>
            <ToggleGroupItem value="asc">期限が近い順</ToggleGroupItem>
            <ToggleGroupItem value="desc">期限が遠い順</ToggleGroupItem>
          </ToggleGroup>
          <ul className="mt-2">
            {choreRows(data, order, today).map((r) => (
              <Row key={r.chore.id} row={r} today={today} onDone={() => guard() && setDoing(r.chore)} />
            ))}
          </ul>
        </>
      )}
      <DoneSheet chore={doing} onClose={() => setDoing(null)} />
    </ChoreFrame>
  );
}

function Row({ row: { chore, last, late }, today, onDone }: { row: ChoreRow; today: string; onDone: () => void }) {
  const due = chore.dueOn ? dueParts(chore.dueOn, today) : null;
  return (
    <li className="flex min-h-15 items-center gap-2 border-b border-border">
      <Link href={choreEditHref(chore.id)} className="press flex min-h-15 min-w-0 flex-1 items-center gap-2 py-1.5 text-foreground no-underline">
        {due ? (
          <span className={cn("w-14 shrink-0 leading-tight", late && "text-destructive")}>
            <span className="block text-base font-heading">{due.date}</span>
            <span className={cn("block type-tab whitespace-nowrap", !late && "text-muted-foreground")}>{due.note}</span>
          </span>
        ) : (
          <span className="w-14 shrink-0 type-note leading-tight text-muted-foreground">
            期限
            <br />
            なし
          </span>
        )}
        <span className="min-w-0 flex-1">
          <span className="block break-words">{chore.name}</span>
          <span className="block text-xs text-muted-foreground">
            {late && (
              <>
                <span className="font-strong text-destructive">期限切れ</span>・
              </>
            )}
            {last ? `前回 ${shortDate(last, today)}` : "まだやっていない"}
          </span>
        </span>
      </Link>
      <Button type="button" variant="ghost" size="text" className="group px-0 text-sm" aria-label={`${chore.name}をやった`} onClick={onDone}>
        <span className="flex h-7.5 items-center rounded-control bg-muted px-3.5 font-strong">やった</span>
      </Button>
    </li>
  );
}
