"use client";

import Link from "next/link";
import { useState } from "react";
import type { ShoppingSnapshot } from "@/modules/shopping/types";
import { cn } from "cn";
import { RetryButton, StateCard } from "./bits";

// 3b の新しい文のカード(docs/design/stock-shopping/ Component Specs 2・3)。形は stock-food の正典のオフラインのカード・状態のカードのまま、文だけが新しい。

/** オフラインのカード。1行目「電波がありません」、2行目に本文、未同期があれば3行目「まだ送っていない変更 N件」 */
export function OfflineNote({ children, pending, className }: { children: React.ReactNode; pending?: number; className?: string }) {
  return (
    <StateCard role="status" title="電波がありません" className={className}>
      {children}
      {pending !== undefined && pending > 0 && (
        <span className="mt-1 block text-base" aria-atomic="true">
          まだ送っていない変更 <span className="tabular-nums">{pending}</span>件
        </span>
      )}
    </StateCard>
  );
}

/** 電波はあるが 1秒を超えて送れていないとき: カードは無く、補足の文字の1行だけ */
export function PendingLine({ count, className }: { count: number; className?: string }) {
  return (
    <p role="status" aria-live="polite" aria-atomic="true" className={`text-base text-muted-foreground ${className ?? ""}`}>
      まだ送っていない変更 <span className="tabular-nums">{count}</span>件
    </p>
  );
}

/** 買い物リストが1つも無い(OD-stock-route-06) */
export function NoListCard({ action, className }: { action: React.ReactNode; className?: string }) {
  return (
    <StateCard title="買い物リストはありません" className={className} action={action}>
      リストを作ると、品物とメモを書けます。
    </StateCard>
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
export function MemoEntryLink({ href, title, body, emptyText, className }: { href: string; title: string; body: string; emptyText: string; className?: string }) {
  const shown = body.replace(/^\s*\n/, "").trim(); // 先頭の空行で、2行のどちらも空に見えないように(stock-feedback F5)
  return (
    <Link href={href} className={cn("card-border flex min-h-16 items-center justify-between gap-3 rounded-lg bg-card p-4 text-card-foreground no-underline active:bg-accent", className)}>
      <span className="min-w-0">
        <span className="block text-lg font-heading">{title}</span>
        <span data-memo-entry-body="" className="line-clamp-2 text-base break-words whitespace-pre-line text-muted-foreground">
          {shown || emptyText}
        </span>
      </span>
      <span aria-hidden="true" className="text-xl text-muted-foreground">
        ›
      </span>
    </Link>
  );
}

/**
 * 買い物メモの自動保存の表示(docs/design/stock-feedback/ OD-stock-feedback-08: 文 B・位置は上・出し続ける)。
 * 端末に書いた間は「この端末に保存しました」、サーバーが受け取ったら「保存しました」。書いていない・拒まれた・書き込み中は何も出さない。
 * 打つ間に文が点滅しないよう、書き込み中(数ミリ秒)は直前の文を残す。場所は取り続ける(出入りで入力欄が動かない)。
 * メモの状態を引数で受け取る(店を読まない)。
 */
export function MemoSaveNote({ state, className }: { state: ShoppingSnapshot["memoSave"]; className?: string }) {
  const [shown, setShown] = useState<"on_device" | "sent" | null>(null);
  const next = state === "on_device" || state === "sent" ? state : state === "saving" ? shown : null;
  if (next !== shown) setShown(next);
  return (
    <p role="status" aria-live="polite" data-memo-save={next ?? "none"} className={cn("min-h-6 text-right text-base text-muted-foreground", className)}>
      {next === "on_device" && "✓ この端末に保存しました"}
      {next === "sent" && "✓ 保存しました"}
    </p>
  );
}
