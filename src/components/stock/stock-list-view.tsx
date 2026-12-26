"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { dayParts, expiryStatus, expiryWord, formatDay } from "@/modules/stock/dates";
import { itemEmoji } from "@/modules/stock/emoji";
import { groupFoodByExpiry, groupFoodStock, outRegulars, type StockRow } from "@/modules/stock/grouping";
import { formatQuantity } from "@/modules/stock/quantity";
import { itemEditHref, itemNewHref, shoppingListHref } from "@/modules/stock/routes";
import type { Item } from "@/modules/stock/types";
import { cn } from "cn";
import { EmptyState, LevelButton, MSG_OFFLINE, OfflineCard, Stepper, loadStateBody, notify } from "./bits";
import { ListSection } from "./card";
import { AddLink, Frame, StockMenu } from "./frame";
import { Pic } from "./icons";
import { useLookup } from "./lookup";
import { useStock } from "./stock-provider";
import { ItemRow, PlainQuantity } from "./stock-row";

// 食材の在庫の一覧(正典 docs/design/ui-refresh/)。はじめは期限順。場所別・ジャンル別にも切り替えられる。

type Mode = "expiry" | "location" | "genre";
const MODES: { value: Mode; label: string }[] = [
  { value: "expiry", label: "期限順" },
  { value: "location", label: "場所別" },
  { value: "genre", label: "ジャンル別" },
];
/** 急ぐ物だけ色を付ける(言葉も添える) */
const INK = { expired: "text-destructive", soon: "text-warn-foreground", none: "" } as const;

export function StockListView() {
  const { store, snapshot } = useStock();
  const { load, connection, data, today } = snapshot;
  const offline = connection === "offline";
  const [mode, setMode] = useState<Mode>("expiry");
  const lookup = useLookup(data);
  const groups = useMemo(() => (mode === "expiry" ? groupFoodByExpiry(data, today) : groupFoodStock(data, mode)), [data, mode, today]);
  const out = useMemo(() => outRegulars(data), [data]);

  const guard = (fn: () => void) => () => (offline ? notify(MSG_OFFLINE) : fn());
  const withUndo = (handle: ReturnType<typeof store.step>) => {
    if (handle) notify(handle.label, { label: "元に戻す", onClick: handle.undo });
  };

  const frame = {
    level: "top", active: "stock", title: "食材",
    actions: (
      <>
        <AddLink href={itemNewHref({ from: "stock" })} label="品物の登録" />
        <StockMenu from="stock" />
      </>
    ),
  } as const;
  const state = loadStateBody({ load, offline, noun: "在庫", onRetry: () => store.reload(), className: "mt-4" });
  if (state !== null) return <Frame {...frame}>{state}</Frame>;

  const row = (r: StockRow) => {
    const { item } = r;
    const place = mode === "location" ? "" : lookup.locationName(r.kind === "count" ? r.stock.locationId : item.locationId);
    const expiresOn = r.kind === "count" ? r.stock.expiresOn : null;
    const ink = INK[expiryStatus(expiresOn, today)];
    const word = expiryWord(expiresOn, today);
    const until = mode !== "expiry" && expiresOn ? `${formatDay(expiresOn, today)}${word ? "" : "まで"}` : "";
    const base = [place, until].filter(Boolean).join("・");
    const day = expiresOn ? dayParts(expiresOn) : null;
    return (
      <ItemRow
        key={r.kind === "count" ? r.stock.id : item.id}
        href={itemEditHref({ id: item.id, from: "stock" })}
        name={item.name}
        pic={itemEmoji(item.name, lookup.genreName(item))}
        before={
          mode === "expiry" && (
            <span className={cn("w-10 shrink-0", ink)}>
              {day && expiresOn && (
                <>
                  <span className="sr-only">期限 {formatDay(expiresOn, today)}</span>
                  <span aria-hidden="true" className="block type-day">{day.day}</span>
                  <span aria-hidden="true" className={cn("block type-tab font-medium", !ink && "text-muted-foreground")}>{day.weekday}</span>
                </>
              )}
            </span>
          )
        }
        sub={
          (base || word) && (
            <>
              {base}
              {base && word && "・"}
              {word && <span className={cn("font-strong", ink)}>{word}</span>}
            </>
          )
        }
      >
        {r.kind === "level" ? (
          <LevelButton name={item.name} level={item.stockLevel ?? "full"} onCycle={guard(() => store.cycleLevel(item.id))} />
        ) : lookup.isCountable(item) ? (
          <Stepper
            text={`${formatQuantity(r.stock.quantity)}${lookup.unitName(item)}`}
            minusLabel={`${item.name}を1減らす`}
            plusLabel={`${item.name}を1増やす`}
            onStep={(delta) => guard(() => withUndo(store.step(r.stock.id, delta)))()}
          />
        ) : (
          <PlainQuantity>{`${formatQuantity(r.stock.quantity)}${lookup.unitName(item)}`}</PlainQuantity>
        )}
      </ItemRow>
    );
  };

  return (
    <Frame {...frame}>
      <ToggleGroup
        aria-label="並べ方"
        className="mt-1"
        value={[mode]}
        onValueChange={(v) => {
          const next = MODES.find((m) => m.value === v[0]);
          if (next) setMode(next.value);
        }}
      >
        {MODES.map((m) => (
          <ToggleGroupItem key={m.value} value={m.value}>
            {m.label}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
      {offline && <OfflineCard className="mt-3" />}
      {groups.length === 0 && (
        <EmptyState pic="🧺" title="食材の在庫はありません">
          右上の ＋ から登録できます。
        </EmptyState>
      )}
      {groups.map((g) => (
        <ListSection key={g.key} title={g.label}>
          {g.rows.map(row)}
        </ListSection>
      ))}
      {out.length > 0 && <OutRegulars items={out} pic={(i) => itemEmoji(i.name, lookup.genreName(i))} />}
    </Frame>
  );
}

/** 切れた「いつもの」の知らせ(一覧の一番下) */
function OutRegulars({ items, pic }: { items: Item[]; pic: (i: Item) => string }) {
  return (
    <section aria-label="切れた いつもの" className="mt-5 flex items-end rounded-field bg-secondary px-3.5 py-1">
      <ul className="min-w-0 flex-1">
        {items.map((item) => (
          <li key={item.id} className="flex min-h-11 items-center">
            <Link href={itemEditHref({ id: item.id, from: "stock" })} aria-label={`${item.name}を編集`} className="press flex min-h-11 min-w-0 flex-1 items-center gap-2.5 py-1 text-foreground no-underline">
              <Pic size="sm">{pic(item)}</Pic>
              <span className="min-w-0 text-sm">
                <span className="block font-strong break-words">{item.name}</span>
                <span className="block text-xs text-muted-foreground">いつもの・切れています</span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
      <Link href={shoppingListHref()} className="press -mr-1.5 flex h-11 shrink-0 items-center px-1.5 text-sm font-strong text-accent-strong no-underline">
        買い物へ
      </Link>
    </section>
  );
}
