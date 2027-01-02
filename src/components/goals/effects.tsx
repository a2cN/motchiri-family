"use client";

import { Dialog } from "@base-ui/react/dialog";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Button } from "@/components/ui/button";
import { signed, totalText } from "@/modules/goals/logic";
import type { Stamp } from "@/modules/goals/types";
import { useGoals } from "./provider";

// ---- 押したときの軽い演出(AC-15・20) ----
type Burst = { id: number; emoji: string; points: number; x: number; y: number };

export function useBurst() {
  const [bursts, setBursts] = useState<(Burst & { until: number })[]>([]);
  const burst = (stamp: Stamp, at: Element) => {
    const r = at.getBoundingClientRect();
    const x = Math.min(window.innerWidth - 50, Math.max(50, r.left + r.width / 2));
    const now = Date.now();
    setBursts((b) => [...b, { id: now + Math.random(), emoji: stamp.emoji, points: stamp.points, x, y: Math.max(70, r.top - 22), until: now + 1300 }]);
  };
  useEffect(() => {
    if (bursts.length === 0) return;
    const timer = setTimeout(() => setBursts((b) => b.filter((x) => x.until > Date.now())), Math.max(0, bursts[0].until - Date.now()) + 10);
    return () => clearTimeout(timer);
  }, [bursts]);
  const layer =
    bursts.length > 0 &&
    createPortal(
      bursts.map((b) => (
        <div key={b.id} aria-hidden="true" data-fx="" className={b.points > 0 ? "goal-fx" : "goal-fx goal-fx-quiet"} style={{ left: b.x, top: b.y }}>
          {b.points > 0 &&
            Array.from({ length: 8 }, (_, i) => (
              <span key={i} className="goal-fx-dot" style={{ "--x": `${Math.round(Math.cos(i * 0.785) * 58)}px`, "--y": `${Math.round(Math.sin(i * 0.785) * 58)}px` } as React.CSSProperties} />
            ))}
          <span className="goal-fx-stamp">{b.emoji}</span>
          <span className="goal-fx-points">{signed(b.points)}</span>
        </div>
      )),
      document.body,
    );
  return { burst, layer };
}

// ---- お祝い(今月初めて目標に届いたときの1回) ----
export function PartyDialog() {
  const { party: pending, setParty, calendar } = useGoals();
  // 押したカレンダーを見ているときだけ出す
  const party = pending && pending.calendarId === calendar?.id ? pending : null;
  return (
    <Dialog.Root open={party !== null} onOpenChange={(o) => !o && setParty(null)}>
      <Dialog.Portal>
        <Dialog.Backdrop forceRender className="fixed inset-0 z-50 bg-overlay" />
        <Dialog.Popup className="fixed inset-0 z-50 flex items-center justify-center overflow-hidden p-6 outline-none">
          <div aria-hidden="true">
            {Array.from({ length: 28 }, (_, i) => (
              <span key={i} className="goal-petal" style={{ left: `${(i * 37) % 100}%`, animationDelay: `${(i * 0.09).toFixed(2)}s`, "--x": `${((i * 53) % 90) - 45}px` } as React.CSSProperties} />
            ))}
          </div>
          <div className="relative w-full max-w-80 rounded-lg bg-popover px-5 pt-7 pb-5 text-center text-popover-foreground shadow-menu">
            <div aria-hidden="true" className="goal-flower">💮</div>
            <Dialog.Title className="mt-2 text-xl font-heading">今月の目標に届きました!</Dialog.Title>
            {party && (
              <Dialog.Description className="mt-1 mb-4 text-muted-foreground">
                {totalText(party.total)}点 / {party.target}点
              </Dialog.Description>
            )}
            <Dialog.Close render={<Button type="button" className="w-full" />}>閉じる</Dialog.Close>
          </div>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
