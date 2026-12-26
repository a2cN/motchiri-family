"use client";

import { Fragment, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { CHECKED_KEY, groupKeyOf, itemOf } from "@/modules/shopping/list-view";
import { MAX_QUANTITY, type ItemName, type ShoppingListEntry, type ShoppingSection, type ShoppingSource } from "@/modules/shopping/types";
import { itemEmoji } from "@/modules/stock/emoji";
import { SUPPLY_GROUP, type GenreGroup } from "@/modules/stock/masters";
import { cn } from "cn";
import { NativeSelect, Stepper } from "./bits";
import { Pic } from "./icons";
import { SortHandle, sortStyle, useSort } from "./sort-handle";

// 買い物リストの行(見た目は正典 docs/design/ui-refresh/、動きは docs/design/stock-route/ と stock-lists/)。ジャンルごとに見出しで分け、チェックした行は一番下へ。
// 行を押す = チェック、右から左へスワイプしきる = 消す、「×1」= 個数・ジャンル・「消す」を開く、右端のつまみ = 同じジャンルの中で並べ替え。縦に動かせばスクロール。

/** 手入力の行には札を出さない(OD-stock-route-08) */
const SOURCE_TAG: Partial<Record<ShoppingSource, { label: string; className?: string }>> = {
  regular: { label: "いつもの" },
  low: { label: "減った" },
  out: { label: "切れた", className: "text-destructive" },
  recipe: { label: "レシピ" },
};
/** これだけ動くまでは、押したのか・スワイプか・スクロールかを決めない */
const SLOP_PX = 10;
/** 行の幅のこの割合を超えて離すと消える */
const SWIPE_RATIO = 0.5;
/** 動かした指を離した直後の click は、チェックに使わない */
const AFTER_MOVE_MS = 80;
/** 行が消えて詰まった直後は、次の行を押してしまわないよう反応しない(「外す」の二度押しの穴) */
export const AFTER_REMOVE_MS = 350;
/** 個数を開いてから、下のタブに隠れていないかを測るまで。文字を打っている間に隠れていたタブが戻るのを待つ */
const REVEAL_DELAY_MS = 50;
/** 開いた部分と下のタブの間 */
const REVEAL_GAP_PX = 8;
/** 戻る動きの長さ(duration-150)より少し長い */
const SWIPE_BACK_MS = 170;
/** チェックした行・ジャンルを変えた行が、新しい場所へ滑る長さ(モックで承認) */
const SLIDE_MS = 280;

export type RowActions = {
  onToggle: (id: string) => void;
  onRemove: (id: string) => void;
  onQuantity: (id: string, quantity: number) => void;
  /** 同じまとまりの中の toIndex 番目へ */
  onMove: (id: string, toIndex: number) => void;
  onGenre: (entry: ShoppingListEntry, groupKey: string) => void;
};

export function ShoppingRows({
  sections, items, groups, offline, beforeChecked, onRemoveChecked, ...actions
}: {
  sections: ShoppingSection[]; items: ItemName[]; groups: GenreGroup[]; offline: boolean;
  /** 「かごに入れた」の上に置くもの(いつもの・減ったものを追加) */
  beforeChecked?: React.ReactNode;
  onRemoveChecked: () => void;
} & RowActions) {
  const root = useRef<HTMLDivElement>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const { sorting, start: startSort, stop: stopSort, isActive: isSorting } = useSort();
  const blocked = useRef(false);
  const openedAt = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const block = (ms: number) => {
    blocked.current = true;
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => (blocked.current = false), ms);
  };
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  // 行が消えた・別のまとまりへ動いた直後は反応しない。動いた行は、前の場所から滑らせる(OD-stock-route-04。動きを減らす設定では動かさない)
  const layout = sections.map((s) => `${s.key}:${s.entries.map((e) => e.id).join(",")}`).join(" ");
  const last = useRef<{ layout: string; place: Map<string, string>; tops: Map<string, number> } | null>(null);
  const toggled = useRef<string | null>(null);
  useLayoutEffect(() => {
    if (sorting || !root.current) return;
    const rows = [...root.current.querySelectorAll<HTMLElement>("li[data-entry]")].map((el) => ({ el, id: el.dataset.entry as string }));
    const tops = new Map(rows.map(({ el, id }) => [id, el.offsetTop]));
    const place = new Map(sections.flatMap((s) => s.entries.map((e) => [e.id, s.key] as const)));
    const prev = last.current;
    last.current = { layout, place, tops };
    if (!prev || prev.layout === layout) return;
    const moved = [...prev.place].some(([id, key]) => place.has(id) && place.get(id) !== key);
    if (moved || [...prev.place.keys()].some((id) => !place.has(id))) block(AFTER_REMOVE_MS);
    if (!moved) return;
    // 別の ul へ移った行は作り直されるので、押したチェックのフォーカスを戻す
    if (toggled.current && document.activeElement === document.body) {
      root.current.querySelector<HTMLElement>(`[data-entry="${toggled.current}"] [role="checkbox"]`)?.focus({ preventScroll: true });
    }
    toggled.current = null;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    for (const { el, id } of rows) {
      const from = prev.tops.get(id);
      const distance = from === undefined ? 0 : from - el.offsetTop;
      if (Math.abs(distance) > 1) el.animate([{ transform: `translateY(${distance}px)` }, { transform: "none" }], { duration: SLIDE_MS, easing: "ease-out" });
    }
  });
  // 並べ替えの途中で相手の変更が届いたら、場所の計算が合わなくなるのでやめる
  const sortedLayout = useRef(layout);
  useLayoutEffect(() => {
    if (sortedLayout.current !== layout) stopSort();
    sortedLayout.current = layout;
  });

  // 開いた部分が下のタブの裏に隠れるときだけ、見える所まで送る。送った直後は、二度押しの2回目が開いた「消す」に当たらないよう反応しない
  useEffect(() => {
    if (openId === null) return;
    const t = setTimeout(() => {
      const row = root.current?.querySelector(`[data-entry="${openId}"]`);
      if (!row) return;
      const limit = document.querySelector("[data-bottom-stack]")?.getBoundingClientRect().top ?? window.innerHeight;
      const hidden = row.getBoundingClientRect().bottom + REVEAL_GAP_PX - limit;
      if (hidden <= 0) return;
      window.scrollBy(0, hidden);
      block(AFTER_REMOVE_MS);
    }, REVEAL_DELAY_MS);
    return () => clearTimeout(t);
  }, [openId]);

  return (
    <div
      ref={root}
      className="relative"
      onClickCapture={(e) => {
        if (!blocked.current) return;
        e.preventDefault();
        e.stopPropagation();
      }}
    >
      {sections.map((s) => (
        <Fragment key={s.key}>
        {s.key === CHECKED_KEY && beforeChecked}
        <section data-group={s.name} aria-labelledby={`shopping-group-${s.key}`} className="pt-3.5">
          <div className="flex items-center justify-between border-b border-border">
            <h2 id={`shopping-group-${s.key}`} className={cn("py-1.5 type-section font-strong", s.key === CHECKED_KEY && "text-muted-foreground")}>
              {s.key === CHECKED_KEY ? `${s.name} ${s.entries.length}件` : s.name}
            </h2>
            {s.key === CHECKED_KEY && (
              <Button type="button" variant="ghost" size="text" className="-mr-2 text-sm" onClick={onRemoveChecked}>
                まとめて消す
              </Button>
            )}
          </div>
          <ul>
            {s.entries.map((e, i) => {
              const sort = sortStyle(sorting, e.id, i, s.entries.some((x) => x.id === sorting?.id));
              return (
                <li
                  key={e.id}
                  data-entry={e.id}
                  data-lifted={sort.lifted ? "" : undefined}
                  className={cn("relative bg-background", sort.className)}
                  style={sort.style}
                >
                  <Row
                    entry={e}
                    pic={itemEmoji(e.name, groups.find((g) => g.key === groupKeyOf(e, items, groups))?.name, itemOf(e, items)?.itemKind)}
                    open={openId === e.id}
                    isBlocked={() => blocked.current || isSorting()}
                    onMoved={() => block(AFTER_MOVE_MS)}
                    onOpen={() => {
                      const now = performance.now();
                      if (openId !== e.id) openedAt.current = now;
                      else if (now - openedAt.current < AFTER_REMOVE_MS) return; // 二度押しで、開いてすぐ閉じない
                      setOpenId(openId === e.id ? null : e.id);
                    }}
                    onLift={(ev) => {
                      if (blocked.current) return;
                      startSort(ev, e.id, {
                        beforeMeasure: () => setOpenId(null),
                        onDrop: (from, to) => {
                          block(AFTER_MOVE_MS);
                          if (to !== from) actions.onMove(e.id, to);
                        },
                      });
                    }}
                    onStep={(delta) => actions.onMove(e.id, i + delta)}
                    onToggle={() => {
                      toggled.current = e.id;
                      setOpenId(null);
                      actions.onToggle(e.id);
                    }}
                    onRemove={() => actions.onRemove(e.id)}
                    onQuantity={(q) => actions.onQuantity(e.id, q)}
                    genre={
                      openId === e.id && (
                        <GenrePicker
                          entry={e}
                          items={items}
                          groups={groups}
                          offline={offline}
                          onPick={(key) => {
                            setOpenId(null);
                            actions.onGenre(e, key);
                          }}
                        />
                      )
                    }
                  />
                </li>
              );
            })}
          </ul>
        </section>
        </Fragment>
      ))}
      {!sections.some((s) => s.key === CHECKED_KEY) && beforeChecked}
    </div>
  );
}

/**
 * 行のジャンル(OD-stock-route-02)。知らない品物は、どのまとまりも選べる(「日用品」なら日用品になる)。
 * もうある品物は種別を変えられない(OD-stock-uiux-19 A)ので、食材は食材のジャンルだけ、日用品は文だけ。
 */
function GenrePicker({ entry, items, groups, offline, onPick }: { entry: ShoppingListEntry; items: ItemName[]; groups: GenreGroup[]; offline: boolean; onPick: (key: string) => void }) {
  const id = `shopping-genre-${entry.id}`;
  const item = itemOf(entry, items);
  const line = "pl-16.5 type-section";
  if (item?.itemKind === "supply") return <p className={cn(line, "pb-2.5")}>ジャンル: 日用品</p>;
  if (offline) return <p className={cn(line, "pb-2.5 text-muted-foreground")}>ジャンルを変えるには、電波が要ります。</p>;
  const current = groupKeyOf(entry, items, groups);
  return (
    <div
      className={cn(line, "flex items-center justify-between gap-3 pb-1")}
      // 選択肢を開くと、離したことが届かない端末がある。行のスワイプとして数えない
      onPointerDown={(e) => e.stopPropagation()}
    >
      <label htmlFor={id} className="shrink-0">
        ジャンル
      </label>
      <div className="min-w-0">
        <NativeSelect id={id} value={current} onChange={(e) => onPick(e.target.value)}>
          {groups
            .filter((g) => (g.key === SUPPLY_GROUP.key ? !item : g.id !== null || g.key === current))
            .map((g) => (
              <option key={g.key} value={g.key}>
                {g.name}
              </option>
            ))}
        </NativeSelect>
      </div>
    </div>
  );
}

function Row({
  entry, pic, open, isBlocked, onMoved, onOpen, onLift, onStep, onToggle, onRemove, onQuantity, genre,
}: {
  entry: ShoppingListEntry;
  pic: string;
  open: boolean;
  isBlocked: () => boolean;
  onMoved: () => void;
  onOpen: () => void;
  onLift: (e: React.PointerEvent) => void;
  onStep: (delta: 1 | -1) => void;
  onToggle: () => void;
  onRemove: () => void;
  onQuantity: (q: number) => void;
  genre: React.ReactNode;
}) {
  const { name, quantity } = entry;
  const tag = entry.isChecked ? undefined : SOURCE_TAG[entry.source];
  const start = useRef<{ pointer: number; x: number; y: number; width: number; moved: "" | "swipe" | "other"; full: boolean } | null>(null);
  const [swipe, setSwipe] = useState<{ dx: number; full: boolean; back?: boolean } | null>(null);
  const back = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (back.current) clearTimeout(back.current);
    },
    [],
  );
  const settle = () => {
    start.current = null;
    setSwipe({ dx: 0, full: false, back: true });
    back.current = setTimeout(() => setSwipe(null), SWIPE_BACK_MS);
  };

  return (
    <div
      // 動かしている間だけ切り取る(いつも切り取ると、少しはみ出すつまみの押せる範囲が欠ける)
      className={cn("relative", swipe && "overflow-clip", open && !swipe && "-mx-3 rounded-lg px-3 shadow-lift")}
      onDragStart={(e) => e.preventDefault()} // マウスで選択された文字のドラッグが始まると、スワイプが途中で切れる
      onPointerDown={(e) => {
        if (isBlocked() || e.button > 0 || !e.isPrimary) return; // 2本めの指は数えない。前の動きが行の外で終わっていても、新しく始める
        if (back.current) clearTimeout(back.current);
        start.current = { pointer: e.pointerId, x: e.clientX, y: e.clientY, width: e.currentTarget.offsetWidth, moved: "", full: false };
      }}
      onPointerMove={(e) => {
        const s = start.current;
        if (!s || s.pointer !== e.pointerId || s.moved === "other") return;
        const dx = s.x - e.clientX; // 右から左が正
        const dy = e.clientY - s.y;
        if (!s.moved) {
          if (Math.hypot(dx, dy) < SLOP_PX) return;
          if (dx <= Math.abs(dy) * 1.3) {
            s.moved = "other"; // 縦(スクロール)か、逆向き。離してもチェックにはしない
            return;
          }
          s.moved = "swipe";
          e.currentTarget.setPointerCapture(e.pointerId); // 指が行の外へ出ても続ける
        }
        s.full = dx > s.width * SWIPE_RATIO;
        setSwipe({ dx: Math.max(0, dx), full: s.full });
      }}
      onPointerUp={(e) => {
        const s = start.current;
        if (!s || s.pointer !== e.pointerId) return;
        start.current = null;
        if (!s.moved) return;
        onMoved();
        if (s.moved === "other") return;
        if (s.full) onRemove();
        else settle();
      }}
      onPointerCancel={() => {
        if (start.current?.moved === "swipe") settle();
        start.current = null;
      }}
    >
      {swipe && (
        <div aria-hidden="true" data-swipe-under="" className="absolute inset-0 flex items-center justify-end bg-destructive px-4 type-section font-strong text-card">
          {swipe.full ? "離すと消えます" : "消す"}
        </div>
      )}
      <div
        className={cn("relative touch-pan-y bg-background select-none", swipe?.back && "transition-transform duration-150 ease-out motion-reduce:transition-none")}
        style={swipe ? { transform: `translateX(${-swipe.dx}px)` } : undefined}
      >
        <div className="flex items-center">
          <label className="flex min-h-11 min-w-0 flex-1 items-center gap-2.5 py-1">
            <Checkbox checked={entry.isChecked} onCheckedChange={onToggle} />
            <Pic size="sm" className={entry.isChecked ? "opacity-50" : undefined}>
              {pic}
            </Pic>
            <span className="min-w-0 leading-snug">
              <span data-entry-name="" className={cn("text-base break-words", entry.isChecked && "text-muted-foreground line-through")}>
                {name}
              </span>
              {tag && <span className={cn("ml-2.5 text-xs font-medium whitespace-nowrap text-muted-foreground", tag.className)}>{tag.label}</span>}
            </span>
          </label>
          <button
            type="button"
            aria-label={`${name}の個数 ${quantity}`}
            aria-expanded={open}
            onClick={onOpen}
            className="press inline-flex size-11 shrink-0 items-center justify-center text-sm outline-none focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
          >
            <span className={quantity > 1 ? "font-strong" : "text-muted-foreground"}>×{quantity}</span>
          </button>
          {!entry.isChecked && <SortHandle name={name} onLift={onLift} onStep={onStep} />}
        </div>
        {open && (
          <div className="flex items-center justify-between pl-16.5">
            <Stepper
              live
              text={quantity}
              minusLabel={`${name}を1減らす`}
              plusLabel={`${name}を1増やす`}
              minusDisabled={quantity <= 1}
              plusDisabled={quantity >= MAX_QUANTITY}
              onStep={(d) => {
                const next = quantity + d;
                if (next >= 1 && next <= MAX_QUANTITY) onQuantity(next);
              }}
            />
            <Button type="button" variant="danger" size="text" className="-mr-2" aria-label={`${name}を消す`} onClick={onRemove}>
              消す
            </Button>
          </div>
        )}
        {genre}
      </div>
    </div>
  );
}
