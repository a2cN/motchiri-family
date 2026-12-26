"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Search, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { itemEmoji } from "@/modules/stock/emoji";
import { formatQuantity } from "@/modules/stock/quantity";
import { itemEditHref, itemNewHref } from "@/modules/stock/routes";
import { filterSupplyRows, supplyGenres, supplyRows, type SupplyRow } from "@/modules/stock/supply";
import { EmptyState, LevelButton, MSG_OFFLINE, OfflineCard, Stepper, loadStateBody, notify } from "./bits";
import { AddLink, Frame, StockMenu } from "./frame";
import { useLookup } from "./lookup";
import { useStock } from "./stock-provider";
import { ItemRow, PlainQuantity } from "./stock-row";

// 日用品の画面(正典 docs/design/ui-refresh/)。題名の下に検索の欄とジャンルの絞り込み、その下に行(登録順、ST-D02)。残量の行は 1 タップ、数の行は ± と数。

const ALL = "all";
const TITLE = "日用品";

export function SupplyView() {
  const { store, snapshot } = useStock();
  const { load, connection, data } = snapshot;
  const offline = connection === "offline";
  const lookup = useLookup(data);
  const rows = useMemo(() => supplyRows(data), [data]);
  const genres = useMemo(() => supplyGenres(data), [data]);

  const [text, setText] = useState("");
  const [query, setQuery] = useState("");
  const [composing, setComposing] = useState(false);
  const [chip, setChip] = useState(ALL);
  const searchRef = useRef<HTMLInputElement>(null);
  const chipsRef = useRef<HTMLDivElement>(null);
  const focusedChip = useRef<string | null>(null);

  // 選んでいたチップの語が、相手の変更で使われなくなったら黙って「すべて」に戻る(打っていた検索の語は残る)
  const activeChip = chip !== ALL && genres.includes(chip) ? chip : ALL;
  if (chip !== activeChip) setChip(activeChip);
  // フォーカスがそのチップにあったなら、「すべて」へ移す(消えた要素にはフォーカスが残らない)
  useEffect(() => {
    const focused = focusedChip.current;
    if (focused !== null && focused !== ALL && !genres.includes(focused)) {
      focusedChip.current = null;
      chipsRef.current?.querySelector<HTMLElement>(`[data-value="${ALL}"]`)?.focus();
    }
  }, [genres]);

  const guard = (fn: () => void) => () => (offline ? notify(MSG_OFFLINE) : fn());
  const withUndo = (handle: ReturnType<typeof store.stepSupply>) => {
    if (handle) notify(handle.label, { label: "元に戻す", onClick: handle.undo });
  };

  const frame = {
    level: "top", active: "supply", title: TITLE,
    actions: (
      <>
        <AddLink href={itemNewHref({ from: "supply" })} label="品物の登録" />
        <StockMenu from="supply" />
      </>
    ),
  } as const;
  const state = loadStateBody({
    load, offline, noun: TITLE, onRetry: () => store.reload(), className: "mt-4",
  });
  if (state !== null) return <Frame {...frame}>{state}</Frame>;

  const q = query.trim();
  const shown = filterSupplyRows(rows, query, activeChip === ALL ? null : activeChip);
  const filtering = q !== "" || activeChip !== ALL;
  const condition = [activeChip !== ALL ? `「${activeChip}」` : "", q !== "" ? `「${q}」` : ""];
  const conditionText = activeChip !== ALL && q !== "" ? `${condition[0]}で${condition[1]}` : condition.join("");
  const clear = () => {
    setText("");
    setQuery("");
    setChip(ALL);
    searchRef.current?.focus();
  };
  // 変換中は絞らない。確定してから絞る(IME。OD-stock-food-10 A の延長)
  const onText = (value: string, isComposing: boolean) => {
    setText(value);
    if (!isComposing) setQuery(value);
  };

  return (
    <Frame {...frame}>
      {rows.length === 0 ? (
        <>
          {offline && <OfflineCard subject={TITLE} className="mt-3" />}
          <EmptyState pic="🧴" title="日用品はまだありません">
            右上の ＋ から登録できます。
          </EmptyState>
        </>
      ) : (
        <>
          <div role="search" className="mt-2">
            <div className="relative">
              <Search aria-hidden="true" className="pointer-events-none absolute top-1/2 left-3 size-4.5 -translate-y-1/2 text-muted-foreground" />
              <Label htmlFor="supply-search" className="sr-only">
                品物名で探す
              </Label>
              <Input
                ref={searchRef}
                id="supply-search"
                type="search"
                autoComplete="off"
                placeholder="品物名で探す"
                className="pr-12 pl-10 [&::-webkit-search-cancel-button]:appearance-none"
                value={text}
                onChange={(e) => onText(e.target.value, composing)}
                onCompositionStart={() => setComposing(true)}
                onCompositionEnd={(e) => {
                  setComposing(false);
                  onText(e.currentTarget.value, false);
                }}
              />
              {text !== "" && (
                <Button type="button" variant="quiet" size="icon" aria-label="検索をクリア" className="absolute top-0 right-0" onClick={() => onText("", false)}>
                  <X aria-hidden="true" className="size-4.5" />
                </Button>
              )}
            </div>
            {genres.length > 0 && (
              <div
                ref={chipsRef}
                className="no-scrollbar -mx-5 overflow-x-auto pl-5"
                onFocusCapture={(e) => {
                  focusedChip.current = (e.target as HTMLElement).dataset.value ?? null;
                }}
                onBlurCapture={() => {
                  // 要素が消えると blur が来ない端末があるので、フォーカスが外へ出たときだけ忘れる
                  focusedChip.current = null;
                }}
              >
                <ToggleGroup look="text" aria-label="ジャンルで絞る" className="w-max pr-5" value={[activeChip]} onValueChange={(v) => setChip(v[0] ?? ALL)}>
                  <ToggleGroupItem value={ALL} data-value={ALL}>すべて</ToggleGroupItem>
                  {genres.map((g) => (
                    <ToggleGroupItem key={g} value={g} data-value={g}>
                      {g}
                    </ToggleGroupItem>
                  ))}
                </ToggleGroup>
              </div>
            )}
          </div>
          {offline && <OfflineCard subject={TITLE} className="mb-3" />}
          <p className={filtering ? "pb-1.5 type-note text-muted-foreground" : "sr-only"} aria-live="polite">
            {filtering ? `${shown.length}件 / ${rows.length}件` : `${rows.length}件`}
          </p>
          <div className="border-t border-border pt-0.5">
            {shown.length === 0 ? (
              <div className="py-4 text-center">
                <p className="text-sm">{conditionText}に合う日用品はありません</p>
                <Button type="button" variant="ghost" size="text" onClick={clear}>
                  条件をクリア
                </Button>
              </div>
            ) : (
              <ul>
                {shown.map((row) => (
                  <SupplyListRow
                    key={row.item.id}
                    row={row}
                    pic={itemEmoji(row.item.name, row.item.supplyGenre, "supply")}
                    unit={lookup.unitName(row.item)}
                    countable={lookup.isCountable(row.item)}
                    offline={offline}
                    onCycle={guard(() => store.cycleLevel(row.item.id))}
                    onStep={(d) => guard(() => withUndo(store.stepSupply(row.item.id, d)))()}
                  />
                ))}
              </ul>
            )}
          </div>
        </>
      )}
    </Frame>
  );
}

function SupplyListRow({
  row, pic, unit, countable, offline, onCycle, onStep,
}: {
  row: SupplyRow; pic: string; unit: string; countable: boolean; offline: boolean; onCycle: () => void; onStep: (d: 1 | -1) => void;
}) {
  const { item } = row;
  const sub = [item.supplyGenre, item.note].filter((x): x is string => x !== null && x !== "").join("・");
  return (
    <ItemRow href={itemEditHref({ id: item.id, from: "supply" })} name={item.name} pic={pic} sub={sub && <span className="line-clamp-1">{sub}</span>}>
      {row.kind === "level" ? (
        <LevelButton name={item.name} level={row.level} disabled={offline} onCycle={onCycle} />
      ) : countable ? (
        <Stepper
          text={`${formatQuantity(row.total)}${unit}`}
          minusLabel={`${item.name}を1つ減らす`}
          plusLabel={`${item.name}を1つ増やす`}
          minusDisabled={offline || row.total <= 0}
          plusDisabled={offline}
          onStep={(d) => {
            if (d === 1 || row.total > 0) onStep(d);
          }}
        />
      ) : (
        <PlainQuantity>{`${formatQuantity(row.total)}${unit}`}</PlainQuantity>
      )}
    </ItemRow>
  );
}
