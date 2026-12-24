"use client";

import { useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";

// つまみでの並べ替え(買い物リストの行、ジャンルの並び順)。少し押し続けると持ち上がる。その前に動いた指は、ふつうのスクロール(OD-stock-route-12)。

/** 持ち上がるまで押し続ける長さ */
const HOLD_MS = 250;
/** 押している間にこれだけ動いたら、並べ替えではなくスクロール */
const HOLD_SLOP_PX = 10;
/** 持ち上げている間だけ true。つまみの touchmove を止めて、画面がスクロールしないようにする */
let lifting = false;

/** 並べ替え中に画面の端へ近づくと、送る */
const EDGE_PX = 72;
const EDGE_STEP_PX = 8;

/** 並べ替えの途中。DOM の順番は変えず、見た目だけをずらす(つかんでいる要素を動かすと、指の動きが届かなくなることがある) */
export type Sorting = { id: string; from: number; to: number; dy: number; height: number };

/** 押しているつまみと、指の今の場所 */
type Held = { grabbed: HTMLElement; pointerId: number; clientY: number };

/** つまみを押し続けて持ち上げてから離すまで。start に渡す ul の子(li)が、上から順に並べ替える行 */
export function useSort() {
  const [sorting, setSorting] = useState<Sorting | null>(null);
  const stopRef = useRef<(() => void) | null>(null);
  useEffect(() => () => stopRef.current?.(), []);

  /** beforeMeasure: 測る前に閉じるもの(高さが変わる)。onDrop: 指を離したとき(to は動いた先。動かなければ from と同じ) */
  const lift = (e: Held, id: string, o: { beforeMeasure?: () => void; onDrop: (from: number, to: number) => void }) => {
    const { grabbed } = e;
    const li = grabbed.closest("li");
    const ul = li?.parentElement;
    if (!li || !ul) return;
    // 開いていた行を閉じてから測る。閉じた分だけ位置がずれても、行が指から離れないようにする
    const before = grabbed.getBoundingClientRect().top;
    if (o.beforeMeasure) flushSync(o.beforeMeasure);
    const shifted = grabbed.getBoundingClientRect().top - before;
    const items = [...ul.children] as HTMLElement[];
    const rows = items.map((el) => ({ top: el.offsetTop, height: el.offsetHeight }));
    const from = items.indexOf(li);
    const height = rows[from].height;
    const pointer = e.pointerId;
    const startY = e.clientY + window.scrollY + shifted;
    let y = e.clientY;
    let to = from;
    const update = () => {
      const dy = y + window.scrollY - startY;
      const center = rows[from].top + height / 2 + dy;
      const mid = (i: number) => rows[i].top + rows[i].height / 2;
      to = from;
      while (to > 0 && center < mid(to - 1)) to--;
      while (to < rows.length - 1 && center > mid(to + 1)) to++;
      setSorting({ id, from, to, dy, height });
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
      lifting = false;
      clearInterval(edge);
      document.removeEventListener("pointermove", move);
      document.removeEventListener("pointerup", drop);
      document.removeEventListener("pointercancel", cancel);
      stopRef.current = null;
      setSorting(null);
    };
    const drop = (ev: PointerEvent) => {
      if (ev.pointerId !== pointer) return;
      stop();
      o.onDrop(from, to);
    };
    const cancel = (ev: PointerEvent) => {
      if (ev.pointerId === pointer) stop();
    };
    document.addEventListener("pointermove", move);
    document.addEventListener("pointerup", drop);
    document.addEventListener("pointercancel", cancel);
    stopRef.current = stop;
    lifting = true;
    update();
  };

  /** つまみを押した。押し続けたら lift、先に動く・離す・スクロールが始まる(pointercancel)なら何もしない */
  const start = (e: React.PointerEvent, ...rest: [id: string, o: Parameters<typeof lift>[2]]) => {
    if (stopRef.current || e.button > 0) return;
    const held: Held = { grabbed: e.currentTarget as HTMLElement, pointerId: e.pointerId, clientY: e.clientY };
    const { clientX, clientY } = e;
    const stop = () => {
      clearTimeout(timer);
      document.removeEventListener("pointermove", move);
      document.removeEventListener("pointerup", end);
      document.removeEventListener("pointercancel", end);
      stopRef.current = null;
    };
    const move = (ev: PointerEvent) => {
      if (ev.pointerId !== held.pointerId) return;
      if (Math.hypot(ev.clientX - clientX, ev.clientY - clientY) > HOLD_SLOP_PX) stop();
      else held.clientY = ev.clientY;
    };
    const end = (ev: PointerEvent) => {
      if (ev.pointerId === held.pointerId) stop();
    };
    const timer = setTimeout(() => {
      stop();
      if (held.grabbed.isConnected) lift(held, ...rest);
    }, HOLD_MS);
    document.addEventListener("pointermove", move);
    document.addEventListener("pointerup", end);
    document.addEventListener("pointercancel", end);
    stopRef.current = stop;
  };

  return { sorting, start, stop: () => stopRef.current?.(), isActive: () => stopRef.current !== null };
}

/** li に付ける見た目。index は ul の中の番号、inList はつかんでいる行と同じ ul か */
export function sortStyle(sorting: Sorting | null, id: string, index: number, inList: boolean): { lifted: boolean; className?: string; style?: React.CSSProperties } {
  if (!sorting || !inList) return { lifted: false };
  if (sorting.id === id) return { lifted: true, className: "z-10 overflow-clip rounded-lg shadow-lift", style: { transform: `translateY(${sorting.dy}px)` } };
  const shift = index > sorting.from && index <= sorting.to ? -sorting.height : index < sorting.from && index >= sorting.to ? sorting.height : 0;
  return { lifted: false, className: "transition-transform duration-150 motion-reduce:transition-none", style: { transform: `translateY(${shift}px)` } };
}

/** つまみ。少し押し続けて動かす。上下の矢印キーでも1つずつ動く */
export function SortHandle({ name, onLift, onStep }: { name: string; onLift: (e: React.PointerEvent) => void; onStep: (delta: 1 | -1) => void }) {
  const ref = useRef<HTMLButtonElement>(null);
  // 持ち上げたあとだけスクロールを止める。押した時点で付いていないと効かない端末があるので、いつも付けておく(React の onTouchMove は止められない)
  useEffect(() => {
    const el = ref.current;
    const hold = (e: TouchEvent) => {
      if (lifting && e.cancelable) e.preventDefault();
    };
    el?.addEventListener("touchmove", hold, { passive: false });
    return () => el?.removeEventListener("touchmove", hold);
  }, []);
  return (
    <button
      ref={ref}
      type="button"
      aria-label={`${name}を並べ替える`}
      data-sort-handle=""
      onPointerDown={(e) => {
        e.stopPropagation(); // 行のスワイプにしない
        onLift(e);
      }}
      onContextMenu={(e) => e.preventDefault()} // 長く押したときのメニューを出さない
      onKeyDown={(e) => {
        if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return;
        e.preventDefault();
        onStep(e.key === "ArrowUp" ? -1 : 1);
      }}
      className="-mr-2.5 inline-flex size-11 shrink-0 cursor-grab touch-pan-y items-center justify-center text-muted-foreground outline-none select-none [-webkit-touch-callout:none] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
    >
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
        <path d="M5 9h14M5 15h14" />
      </svg>
    </button>
  );
}
