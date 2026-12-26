"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Toggle } from "@/components/ui/toggle";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { itemEmoji } from "@/modules/stock/emoji";
import { groupItemsByGenre } from "@/modules/stock/items";
import { restockLabel } from "@/modules/stock/restock";
import { itemEditHref, itemsHref, parseItemsQuery, stockHref } from "@/modules/stock/routes";
import { groupSupplyItemsByGenre } from "@/modules/stock/supply";
import { EmptyState, MSG_OFFLINE, OfflineCard, loadStateBody, notify } from "./bits";
import { ListSection } from "./card";
import { Frame } from "./frame";
import { useLookup } from "./lookup";
import { useStock } from "./stock-provider";
import { ItemRow } from "./stock-row";

// 品物の一覧(正典 docs/design/ui-refresh/)。「食材 / 日用品」の切り替えと、ジャンルごとの行。
// 来た元(from)と見ている種別(kind)は URL のクエリで持つ(30 S-10)。切り替えは履歴を増やさない。
export function ItemsView() {
  const { store, snapshot } = useStock();
  const router = useRouter();
  const { from, kind } = parseItemsQuery(useSearchParams());
  const { load, connection, data } = snapshot;
  const lookup = useLookup(data);
  const offline = connection === "offline";
  const groups =
    kind === "food"
      ? groupItemsByGenre(data).map((g) => ({ key: g.genreId, label: g.label, items: g.items }))
      : groupSupplyItemsByGenre(data).map((g) => ({ key: g.genre ?? "", label: g.genre ?? "ジャンルなし", items: g.items }));
  const total = groups.reduce((a, g) => a + g.items.length, 0);
  const frame = { backHref: stockHref(from), active: "items", title: "品物の一覧" } as const;
  const guard = (fn: () => void) => () => (offline ? notify(MSG_OFFLINE) : fn());

  const stateBody = loadStateBody({ load, offline, noun: "品物", onRetry: () => store.reload(), className: "mt-4" });
  if (stateBody !== null) return <Frame {...frame}>{stateBody}</Frame>;

  const remove = (itemId: string) => {
    const handle = store.deleteItem(itemId);
    if (handle) notify(handle.label, { label: "元に戻す", onClick: handle.undo });
  };

  return (
    <Frame {...frame} headerNote={<span aria-live="polite">{total}件</span>}>
      <ToggleGroup
        aria-label="品物の種別"
        className="mt-1"
        value={[kind]}
        onValueChange={(v) => {
          if (v[0] === "food" || v[0] === "supply") router.replace(itemsHref({ from, kind: v[0] }));
        }}
      >
        <ToggleGroupItem value="food">食材</ToggleGroupItem>
        <ToggleGroupItem value="supply">日用品</ToggleGroupItem>
      </ToggleGroup>
      {offline && <OfflineCard subject="品物" className="mt-3" />}
      {groups.length === 0 && (
        <EmptyState pic="📦" title="品物はありません">
          {kind === "food" ? "食材" : "日用品"}の画面の ＋ から登録できます。
        </EmptyState>
      )}
      {groups.map((g) => (
        <ListSection key={g.key || "none"} title={g.label} aside={`${g.items.length}件`}>
          {g.items.map((item) => (
            <ItemRow
              key={item.id}
              href={itemEditHref({ id: item.id, from: "items", items: { from, kind } })}
              name={item.name}
              pic={itemEmoji(item.name, lookup.genreName(item), item.itemKind)}
              sub={`${item.tracking === "count" ? "数" : "残量"}で管理・${restockLabel(item, lookup.unitName(item))}`}
            >
              <div className="flex shrink-0 items-center">
                <Toggle
                  aria-label={`${item.name}をいつものにする`}
                  pressed={item.isRegular}
                  aria-disabled={offline || undefined}
                  onPressedChange={(v) => guard(() => store.setRegular(item.id, v))()}
                >
                  いつもの
                </Toggle>
                <Button type="button" variant="quiet" size="text" className="-mr-2 text-sm" aria-label={`${item.name}を削除`} aria-disabled={offline || undefined} onClick={guard(() => remove(item.id))}>
                  削除
                </Button>
              </div>
            </ItemRow>
          ))}
        </ListSection>
      ))}
    </Frame>
  );
}
