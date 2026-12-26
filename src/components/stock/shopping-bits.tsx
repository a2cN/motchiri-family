"use client";

import Link from "next/link";
import { useState } from "react";
import type { ShoppingSnapshot } from "@/modules/shopping/types";
import { cn } from "cn";
import { EmptyState, RetryButton, StateCard } from "./bits";
import { NextIcon } from "./icons";

// 買い物リスト・メモの知らせ(正典 docs/design/ui-refresh/。文は docs/design/stock-shopping/ Component Specs 2・3)。

/** オフラインのカード。1行目「電波がありません」、2行目に本文、未同期があれば3行目「まだ送っていない変更 N件」 */
export function OfflineNote({ children, pending, className }: { children: React.ReactNode; pending?: number; className?: string }) {
  return (
    <StateCard role="status" title="電波がありません" className={className}>
      {children}
      {pending !== undefined && pending > 0 && (
        <span className="block" aria-atomic="true">
          まだ送っていない変更 <span className="tabular-nums">{pending}</span>件
        </span>
      )}
    </StateCard>
  );
}

/** 電波はあるが 1秒を超えて送れていないとき: カードは無く、補足の文字の1行だけ */
export function PendingLine({ count, className }: { count: number; className?: string }) {
  return (
    <p role="status" aria-live="polite" aria-atomic="true" className={`type-note text-muted-foreground ${className ?? ""}`}>
      まだ送っていない変更 <span className="tabular-nums">{count}</span>件
    </p>
  );
}

/** 買い物リストが1つも無い(OD-stock-route-06) */
export function NoListCard({ action }: { action: React.ReactNode }) {
  return (
    <EmptyState pic="🛒" title="買い物リストはありません" action={action}>
      リストを作ると、品物とメモを書けます。
    </EmptyState>
  );
}

export const OFFLINE_BODY = "買い物リストとメモは、このまま使えます。変えたところは、電波が戻ると送ります。";

/** ローカルが空(電波が無く、端末に写しも無い)のカード。名詞だけ画面ごとに替える(docs/design/stock-shopping/ States) */
export function NoLocalCopyCard({ noun, onRetry, className }: { noun: string; onRetry: () => void; className?: string }) {
  return (
    <StateCard role="status" title="電波がありません" className={className} action={<RetryButton onClick={onRetry} />}>
      この端末には、まだ{noun}がありません。電波のある所で一度開くと、電波が無くても使えるようになります。
    </StateCard>
  );
}

/**
 * スマホの買い物リストの、買い物メモの入口(md 以上では出さない。docs/design/stock-feedback/ F2)。本文は2行まで、切れたら「…」。
 * メモの値は引数で受け取る(店を読まない)。
 * 本文に `block` を付けない: `display: block` が `line-clamp-2` の `display: -webkit-box` を上書きして、行の数の制限が効かなくなる。
 */
export function MemoEntryLink({ href, body, className }: { href: string; body: string; className?: string }) {
  const shown = body.replace(/^\s*\n/, "").trim(); // 先頭の空行で、2行のどちらも空に見えないように(stock-feedback F5)
  return (
    <Link href={href} aria-label={`買い物メモ ${shown || "まだ何も書いていません"}`} className={cn("press flex min-h-11 items-center gap-1 py-1 text-muted-foreground no-underline", className)}>
      <span data-memo-entry-body="" className="line-clamp-2 min-w-0 text-sm break-words whitespace-pre-line">
        {shown || "メモを書く"}
      </span>
      <NextIcon className="size-3.5" />
    </Link>
  );
}

/**
 * 買い物メモの自動保存の表示(docs/design/stock-feedback/ OD-stock-feedback-08: 文 B・出し続ける)。
 * 端末に書いた間は「この端末に保存しました」、サーバーが受け取ったら「保存しました」。書いていない・拒まれた・書き込み中は「自動で保存」。
 * 打つ間に文が点滅しないよう、書き込み中(数ミリ秒)は直前の文を残す。場所は取り続ける(出入りで入力欄が動かない)。
 * メモの状態を引数で受け取る(店を読まない)。
 */
export function MemoSaveNote({ state, className }: { state: ShoppingSnapshot["memoSave"]; className?: string }) {
  const [shown, setShown] = useState<"on_device" | "sent" | null>(null);
  const next = state === "on_device" || state === "sent" ? state : state === "saving" ? shown : null;
  if (next !== shown) setShown(next);
  return (
    <span role="status" aria-live="polite" data-memo-save={next ?? "none"} className={cn("whitespace-nowrap text-muted-foreground", className)}>
      {next === "on_device" ? "✓ この端末に保存しました" : next === "sent" ? "✓ 保存しました" : "自動で保存"}
    </span>
  );
}
