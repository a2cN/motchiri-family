"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { MAX_QUANTITY, type ShoppingListEntry, type ShoppingSource } from "@/modules/shopping/types";
import { cn } from "cn";

// 買い物リストの行(docs/design/stock-lists/ OD-stock-lists-03・04)。
// 行を押す = チェック、左から右へスワイプしきる = 消す、「×1」= 個数と「消す」を開く、右端のつまみ = 並べ替え。縦に動かせばスクロール。

const SOURCE_BADGE: Record<ShoppingSource, { label: string; variant: "secondary" | "warn" | "alert" | "muted" }> = {
  regular: { label: "いつもの", variant: "secondary" },
  low: { label: "減った", variant: "warn" },
  out: { label: "切れた", variant: "alert" },
  manual: { label: "手入力", variant: "muted" },
  recipe: { label: "レシピ", variant: "muted" },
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
/** 並べ替え中に画面の端へ近づくと、送る */
const EDGE_PX = 72;
const EDGE_STEP_PX = 8;

export type RowActions = {
  onToggle: (id: string) => void;
  onRemove: (id: string) => void;
  onQuantity: (id: string, quantity: number) => void;
  onMove: (id: string, toIndex: number) => void;
};

/** 並べ替えの途中。DOM の順番は変えず、見た目だけをずらす(つかんでいる要素を動かすと、指の動きが届かなくなることがある) */
type Sorting = { id: string; from: number; to: number; dy: number; height: number };

export function ShoppingRows({ entries, ...actions }: { entries: ShoppingListEntry[] } & RowActions) {
  const list = useRef<HTMLUListElement>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [sorting, setSorting] = useState<Sorting | null>(null);
  const stopSort = useRef<(() => void) | null>(null);
  const blocked = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const block = (ms: number) => {
    blocked.current = true;
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => (blocked.current = false), ms);
  };
  const ids = entries.map((e) => e.id).join(" ");
  const shown = useRef(ids);
  useLayoutEffect(() => {
    if (shown.current === ids) return;
    const now = new Set(ids.split(" "));
    if (shown.current.split(" ").some((id) => id !== "" && !now.has(id))) block(AFTER_REMOVE_MS);
    shown.current = ids;
    stopSort.current?.(); // 並べ替えの途中で相手の変更が届いたら、場所の計算が合わなくなるのでやめる
  }, [ids]);
  useEffect(
    () => () => {
      stopSort.current?.();
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  // 開いた部分が下のタブの裏に隠れるときだけ、見える所まで送る。送った直後は、二度押しの2回目が開いた「消す」に当たらないよう反応しない
  useEffect(() => {
    if (openId === null) return;
    const t = setTimeout(() => {
      const row = list.current?.querySelector(`[data-entry="${openId}"]`);
      if (!row) return;
      const limit = document.querySelector("[data-bottom-stack]")?.getBoundingClientRect().top ?? window.innerHeight;
      const hidden = row.getBoundingClientRect().bottom + REVEAL_GAP_PX - limit;
      if (hidden <= 0) return;
      window.scrollBy(0, hidden);
      block(AFTER_REMOVE_MS);
    }, REVEAL_DELAY_MS);
    return () => clearTimeout(t);
  }, [openId]);

  const startSort = (e: React.PointerEvent, entry: ShoppingListEntry) => {
    const ul = list.current;
    if (!ul || blocked.current || stopSort.current || e.button > 0) return;
    e.preventDefault();
    // 開いていた行を閉じてから測る。閉じた分だけ位置がずれても、行が指から離れないようにする
    const grabbed = e.currentTarget as HTMLElement;
    const before = grabbed.getBoundingClientRect().top;
    flushSync(() => setOpenId(null));
    const shifted = grabbed.getBoundingClientRect().top - before;
    const rows = [...ul.children].map((el) => ({ top: (el as HTMLElement).offsetTop, height: (el as HTMLElement).offsetHeight }));
    const from = entries.findIndex((x) => x.id === entry.id);
    const height = rows[from].height;
    const pointer = e.pointerId;
    const start = e.clientY + window.scrollY + shifted;
    let y = e.clientY;
    let to = from;
    const update = () => {
      const dy = y + window.scrollY - start;
      const center = rows[from].top + height / 2 + dy;
      const mid = (i: number) => rows[i].top + rows[i].height / 2;
      to = from;
      while (to > 0 && center < mid(to - 1)) to--;
      while (to < rows.length - 1 && center > mid(to + 1)) to++;
      setSorting({ id: entry.id, from, to, dy, height });
    };
    const move = (ev: PointerEvent) => {
      if (ev.pointerId !== pointer) return;
      y = ev.clientY;
      update();
    };
    // 画面より長いリスト: 端に近づいている間、少しずつ送る
    const edge = setInterval(() => {
      const bottom = document.querySelector("[data-bottom-stack]")?.getBoundingClientRect().top ?? window.innerHeight;
      const step = y < EDGE_PX * 2 ? -EDGE_STEP_PX : y > bottom - EDGE_PX ? EDGE_STEP_PX : 0;
      if (step === 0) return;
      window.scrollBy(0, step);
      update();
    }, 16);
    const stop = () => {
      clearInterval(edge);
      document.removeEventListener("pointermove", move);
      document.removeEventListener("pointerup", drop);
      document.removeEventListener("pointercancel", cancel);
      stopSort.current = null;
      setSorting(null);
    };
    const drop = (ev: PointerEvent) => {
      if (ev.pointerId !== pointer) return;
      stop();
      block(AFTER_MOVE_MS);
      if (to !== from) actions.onMove(entry.id, to);
    };
    const cancel = (ev: PointerEvent) => {
      if (ev.pointerId === pointer) stop();
    };
    document.addEventListener("pointermove", move);
    document.addEventListener("pointerup", drop);
    document.addEventListener("pointercancel", cancel);
    stopSort.current = stop;
    update();
  };

  return (
    <ul
      ref={list}
      className="relative"
      onClickCapture={(e) => {
        if (!blocked.current) return;
        e.preventDefault();
        e.stopPropagation();
      }}
    >
      {entries.map((e, i) => {
        const lifted = sorting?.id === e.id;
        let shift = 0;
        if (sorting && !lifted) {
          if (i > sorting.from && i <= sorting.to) shift = -sorting.height;
          if (i < sorting.from && i >= sorting.to) shift = sorting.height;
        }
        return (
          <li
            key={e.id}
            data-entry={e.id}
            data-lifted={lifted ? "" : undefined}
            className={cn(
              "relative border-t border-border first:border-t-0",
              sorting && !lifted && "transition-transform duration-150 motion-reduce:transition-none",
              lifted && "z-10 overflow-clip rounded-lg shadow-lift",
            )}
            style={sorting ? { transform: `translateY(${lifted ? sorting.dy : shift}px)` } : undefined}
          >
            <Row
              entry={e}
              open={openId === e.id}
              isBlocked={() => blocked.current || stopSort.current !== null}
              onMoved={() => block(AFTER_MOVE_MS)}
              onOpen={() => setOpenId(openId === e.id ? null : e.id)}
              onLift={(ev) => startSort(ev, e)}
              onStep={(delta) => actions.onMove(e.id, i + delta)}
              onToggle={() => actions.onToggle(e.id)}
              onRemove={() => actions.onRemove(e.id)}
              onQuantity={(q) => actions.onQuantity(e.id, q)}
            />
          </li>
        );
      })}
    </ul>
  );
}

function Row({
  entry, open, isBlocked, onMoved, onOpen, onLift, onStep, onToggle, onRemove, onQuantity,
}: {
  entry: ShoppingListEntry;
  open: boolean;
  isBlocked: () => boolean;
  onMoved: () => void;
  onOpen: () => void;
  onLift: (e: React.PointerEvent) => void;
  onStep: (delta: 1 | -1) => void;
  onToggle: () => void;
  onRemove: () => void;
  onQuantity: (q: number) => void;
}) {
  const { name, quantity } = entry;
  const badge = SOURCE_BADGE[entry.source];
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
      className={cn("relative", swipe && "overflow-clip")}
      onPointerDown={(e) => {
        if (isBlocked() || e.button > 0 || start.current) return;
        if (back.current) clearTimeout(back.current);
        start.current = { pointer: e.pointerId, x: e.clientX, y: e.clientY, width: e.currentTarget.offsetWidth, moved: "", full: false };
      }}
      onPointerMove={(e) => {
        const s = start.current;
        if (!s || s.pointer !== e.pointerId || s.moved === "other") return;
        const dx = e.clientX - s.x;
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
        <div aria-hidden="true" data-swipe-under="" className="absolute inset-0 flex items-center bg-alert px-4 font-strong text-alert-foreground">
          {swipe.full ? "離すと消えます" : "消す"}
        </div>
      )}
      <div
        className={cn("relative touch-pan-y bg-card select-none", swipe?.back && "transition-transform duration-150 ease-out motion-reduce:transition-none")}
        style={swipe ? { transform: `translateX(${swipe.dx}px)` } : undefined}
      >
        <div className="flex items-center">
          <label className="flex min-h-16 min-w-0 flex-1 items-center gap-3 py-2 md:min-h-14">
            <Checkbox checked={entry.isChecked} onCheckedChange={onToggle} />
            <span className="flex min-w-0 flex-col items-start gap-1 md:flex-row md:items-center md:gap-3">
              <span data-entry-name="" className={cn("min-w-0 text-lg font-strong break-words", entry.isChecked && "text-muted-foreground line-through")}>
                {name}
              </span>
              <Badge variant={badge.variant}>{badge.label}</Badge>
            </span>
          </label>
          <button
            type="button"
            aria-label={`${name}の個数 ${quantity}`}
            aria-expanded={open}
            onClick={onOpen}
            className="ml-2 inline-flex h-11 min-w-11 shrink-0 items-center justify-center text-base tabular-nums outline-none focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
          >
            <span className={cn("inline-flex h-8 items-center rounded-control px-2.5", quantity > 1 ? "bg-secondary font-strong text-secondary-foreground" : "text-muted-foreground")}>×{quantity}</span>
          </button>
          <button
            type="button"
            aria-label={`${name}を並べ替える`}
            data-sort-handle=""
            onPointerDown={(e) => {
              e.stopPropagation(); // 行のスワイプにしない
              onLift(e);
            }}
            onKeyDown={(e) => {
              if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return;
              e.preventDefault();
              onStep(e.key === "ArrowUp" ? -1 : 1);
            }}
            className="-mr-2.5 inline-flex size-11 shrink-0 cursor-grab touch-none items-center justify-center text-muted-foreground outline-none focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
          >
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
              <path d="M5 9h14M5 15h14" />
            </svg>
          </button>
        </div>
        {open && (
          <div className="flex items-center justify-between pb-3 pl-10">
            <span className="flex items-center gap-2">
              <Button type="button" variant="secondary" size="icon" aria-label={`${name}を1減らす`} aria-disabled={quantity <= 1 || undefined} onClick={() => quantity > 1 && onQuantity(quantity - 1)}>
                <span aria-hidden="true">−</span>
              </Button>
              <span aria-live="polite" className="min-w-8 text-center text-lg tabular-nums">
                {quantity}
              </span>
              <Button
                type="button"
                variant="secondary"
                size="icon"
                aria-label={`${name}を1増やす`}
                aria-disabled={quantity >= MAX_QUANTITY || undefined}
                onClick={() => quantity < MAX_QUANTITY && onQuantity(quantity + 1)}
              >
                <span aria-hidden="true">+</span>
              </Button>
            </span>
            <Button type="button" variant="ghost" size="text" aria-label={`${name}を消す`} onClick={onRemove}>
              消す
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}
