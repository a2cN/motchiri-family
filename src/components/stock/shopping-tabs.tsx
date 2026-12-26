"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { MAX_TAB_NAME, type ShoppingTab } from "@/modules/shopping/types";
import { checkInHref, genreOrderHref } from "@/modules/stock/routes";
import { ActionMenu } from "./action-menu";
import { PlusIcon } from "./icons";

// 買い物リストのタブ(見た目は正典 docs/design/ui-refresh/、動きは OD-stock-lists-01・06)。文字だけのタブと ＋、名前の欄、右上の ⋯。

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
    <div ref={ref} className="no-scrollbar -mx-5 flex items-center overflow-x-auto px-5 md:-mx-9 md:px-9">
      <ToggleGroup look="text" aria-label="買い物リストを選ぶ" className="shrink-0" value={activeId ? [activeId] : []} onValueChange={(v) => v[0] && onSelect(String(v[0]))}>
        {tabs.map((t) => (
          <ToggleGroupItem key={t.id} value={t.id} className="shrink-0">
            {t.name}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
      <Button type="button" variant="quiet" size="icon" aria-label="リストを足す" className="ml-1" onClick={onNew}>
        <PlusIcon />
      </Button>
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
      className="mt-1 mb-3 rounded-lg bg-grouped p-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (name.trim() === "") {
          setError(true);
          document.getElementById("shopping-tab-name")?.focus();
        } else onSubmit(name);
      }}
    >
      <Label htmlFor="shopping-tab-name" className="mb-1.5 type-note font-strong text-muted-foreground">
        {isNew ? "新しいリストの名前" : "リストの名前"}
      </Label>
      <Input id="shopping-tab-name" className="bg-card" autoFocus value={name} maxLength={MAX_TAB_NAME} autoComplete="off" enterKeyHint="done"
        aria-invalid={error || undefined}
        aria-describedby={error ? "shopping-tab-name-err" : undefined}
        onChange={(e) => {
          setName(e.target.value);
          setError(false);
        }}
      />
      {error && (
        <p id="shopping-tab-name-err" className="mt-1 type-note text-destructive">
          名前を入れてください
        </p>
      )}
      <div className="mt-3 flex items-center gap-2">
        <Button type="submit" className="h-11">
          {isNew ? "作る" : "変える"}
        </Button>
        <Button type="button" variant="ghost" size="text" onClick={onCancel}>
          やめる
        </Button>
      </div>
    </form>
  );
}

/** 右上の ⋯。在庫に登録(チェックがあるとき)・ジャンルの並び順・名前を変える・消す */
export function TabMenu({ checkedCount, onRename, onRemove }: { checkedCount: number; onRename: () => void; onRemove: () => void }) {
  const router = useRouter();
  return (
    <ActionMenu
      label="このリストの操作"
      actions={[
        ...(checkedCount > 0 ? [{ label: `在庫に登録(${checkedCount}件)`, onSelect: () => router.push(checkInHref()) }] : []),
        { label: "ジャンルの並び順", onSelect: () => router.push(genreOrderHref()) },
        { label: "リストの名前を変える", onSelect: onRename, keepFocus: true },
        { label: "リストを消す", onSelect: onRemove, danger: true },
      ]}
    />
  );
}
