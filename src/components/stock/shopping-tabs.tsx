"use client";

import { Menu } from "@base-ui/react/menu";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toggleVariants } from "@/components/ui/toggle";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { MAX_TAB_NAME, type ShoppingTab } from "@/modules/shopping/types";
import { checkInHref, genreOrderHref } from "@/modules/stock/routes";
import { cn } from "cn";

// 買い物リストのタブ(docs/design/stock-lists/ OD-stock-lists-01・06)。丸いタブと ＋、名前のカード、右上の ⋯。

/** 多いときは横に送る。開いているタブは、いつも見える所に置く */
export function TabStrip({ tabs, activeId, onSelect, onNew }: { tabs: ShoppingTab[]; activeId: string | null; onSelect: (id: string) => void; onNew: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const strip = ref.current;
    const chip = strip?.querySelector<HTMLElement>("[aria-pressed=true]");
    if (!strip || !chip) return;
    const s = strip.getBoundingClientRect();
    const c = chip.getBoundingClientRect();
    if (c.left < s.left + 24) strip.scrollLeft -= s.left + 24 - c.left;
    else if (c.right > s.right - 24) strip.scrollLeft += c.right - (s.right - 24);
  }, [activeId, tabs.length]);
  return (
    <div ref={ref} className="no-scrollbar -mx-6 mt-1.5 flex gap-2 overflow-x-auto px-6 py-1 md:-mx-8 md:px-8">
      <ToggleGroup aria-label="買い物リストを選ぶ" className="shrink-0 flex-nowrap" value={activeId ? [activeId] : []} onValueChange={(v) => v[0] && onSelect(String(v[0]))}>
        {tabs.map((t) => (
          <ToggleGroupItem key={t.id} value={t.id} className="shrink-0">
            {t.name}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
      <button type="button" aria-label="リストを足す" className={cn(toggleVariants(), "shrink-0")} onClick={onNew}>
        <span aria-hidden="true" className="text-xl">
          ＋
        </span>
      </button>
    </div>
  );
}

/** 新しいリストの名前・名前を変える */
export function TabNameForm({ initial, onSubmit, onCancel }: { initial: string | null; onSubmit: (name: string) => void; onCancel: () => void }) {
  const [name, setName] = useState(initial ?? "");
  const [error, setError] = useState(false);
  const isNew = initial === null;
  return (
    <form
      className="card-border mt-3 rounded-lg bg-card p-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (name.trim() === "") {
          setError(true);
          document.getElementById("shopping-tab-name")?.focus();
        } else onSubmit(name);
      }}
    >
      <Label htmlFor="shopping-tab-name" className="mb-1">
        {isNew ? "新しいリストの名前" : "リストの名前"}
      </Label>
      <Input id="shopping-tab-name" autoFocus value={name} maxLength={MAX_TAB_NAME} autoComplete="off" enterKeyHint="done"
        aria-invalid={error || undefined}
        aria-describedby={error ? "shopping-tab-name-err" : undefined}
        onChange={(e) => {
          setName(e.target.value);
          setError(false);
        }}
      />
      {error && (
        <p id="shopping-tab-name-err" className="mt-1 text-base text-destructive">
          名前を入れてください
        </p>
      )}
      <div className="mt-3 flex items-center gap-3">
        <Button type="submit" className="w-24">
          {isNew ? "作る" : "変える"}
        </Button>
        <Button type="button" variant="ghost" onClick={onCancel}>
          やめる
        </Button>
      </div>
    </form>
  );
}

const ITEM = "flex min-h-13 w-full cursor-default items-center border-t border-border px-4 text-base break-words outline-none first:border-t-0 data-highlighted:bg-accent";

/** h1 の右の ⋯。在庫に登録(チェックがあるとき)・名前を変える・ジャンルの並び順・消す */
export function TabMenu({ name, checkedCount, onRename, onRemove }: { name: string; checkedCount: number; onRename: () => void; onRemove: () => void }) {
  const router = useRouter();
  const renaming = useRef(false);
  return (
    <Menu.Root modal={false}>
      <Menu.Trigger render={<Button type="button" variant="ghost" size="icon" aria-label="このリストの操作" className="-mr-2.5" />}>
        <svg width="24" height="24" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
          <circle cx="5" cy="12" r="2" />
          <circle cx="12" cy="12" r="2" />
          <circle cx="19" cy="12" r="2" />
        </svg>
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Positioner align="end" sideOffset={4} collisionPadding={24} className="z-30">
          <Menu.Popup
            // 名前を変えるときは、名前の欄(autoFocus)からフォーカスを取り返さない
            finalFocus={() => {
              const keep = renaming.current;
              renaming.current = false;
              return !keep;
            }}
            className="card-border max-w-80 min-w-56 overflow-hidden rounded-lg bg-card text-card-foreground shadow-lift outline-none"
          >
            {checkedCount > 0 && (
              <Menu.Item className={ITEM} onClick={() => router.push(checkInHref())}>
                在庫に登録({checkedCount}件)
              </Menu.Item>
            )}
            <Menu.Item
              className={ITEM}
              onClick={() => {
                renaming.current = true;
                onRename();
              }}
            >
              「{name}」の名前を変える
            </Menu.Item>
            <Menu.Item className={ITEM} onClick={() => router.push(genreOrderHref())}>
              ジャンルの並び順
            </Menu.Item>
            <Menu.Item className={ITEM} onClick={onRemove}>
              「{name}」を消す
            </Menu.Item>
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  );
}
