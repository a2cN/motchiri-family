"use client";

import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { shoppingListHref } from "@/modules/stock/routes";
import { loadStateBody } from "./bits";
import { Frame } from "./frame";
import { MemoSaveNote, NoListCard, NoLocalCopyCard, OFFLINE_BODY, OfflineNote, PendingLine } from "./shopping-bits";
import { useShopping } from "./shopping-provider";
import { useAfterDelay } from "./stock-provider";

// 買い物メモの画面(docs/design/stock/ の mock-shopping-memo.png)。開いているタブのメモ(h1 の下がタブの名前。OD-stock-lists-01)。保存のボタンは無い。打った内容は全文を1つの値として送る(後勝ち。ADR 0004 §2)。

export function ShoppingMemoView() {
  const { store, snapshot } = useShopping();
  const { load, connection, hasLocalCopy, localLoaded, tabs, activeTabId, memo, memoSave, memoWaiting, pendingCount } = snapshot;
  const offline = connection === "offline";
  // 電波はあるが1秒を超えて送れない: 「まだ送っていない変更 N件」を自動保存の表示と並べて出す(docs/design/stock-feedback/ の save-b-top-stuck。買い物リストと同じ条件)
  // 打っている間の待ち(memoWaiting。送る前の 0.6 秒の待ち)は「送れない」ではないので数えない: 打ち続けると入力欄が下がって戻るため(評価役 F2)
  const stuck = useAfterDelay(pendingCount > 0 && connection === "online" && !memoWaiting, 1000);
  const frame = { back: "list", backHref: shoppingListHref(), active: "shopping-list", title: "買い物メモ", widthClass: "max-w-[40rem]" } as const;

  // 電波が無く、端末に写しも無い: 正典の「ローカルが空」のカード(stock-shopping の States。名詞だけ「買い物メモ」)。「読み込んでいます…」を出し続けない
  if (offline && localLoaded && !hasLocalCopy) {
    return (
      <Frame {...frame}>
        <NoLocalCopyCard noun="買い物メモ" onRetry={() => store.reload()} className="mt-4" />
      </Frame>
    );
  }
  const state = loadStateBody({ load, offline: false, noun: "買い物メモ", onRetry: () => store.reload(), className: "mt-4" });
  if (state !== null) return <Frame {...frame}>{state}</Frame>;

  if (activeTabId === null) {
    return (
      <Frame {...frame}>
        <NoListCard
          className="mt-4"
          action={
            <Link href={shoppingListHref()} className={buttonVariants({ className: "w-full no-underline" })}>
              買い物リストを開く
            </Link>
          }
        />
      </Frame>
    );
  }

  return (
    <Frame {...frame}>
      <p className="text-base break-words text-muted-foreground">{tabs.find((t) => t.id === activeTabId)?.name}</p>
      <MemoSaveNote state={memoSave} className="mt-4" />
      <Label htmlFor="shopping-memo" className="sr-only">
        買い物メモ
      </Label>
      <Textarea id="shopping-memo" className="mt-2 min-h-[50dvh] rounded-lg" value={memo} maxLength={10_000} onChange={(e) => store.setMemo(e.target.value)} />
      {/* 電波の知らせは欄の下。出入りしても、打っている欄が動かない */}
      {offline && (
        <OfflineNote className="mt-4" pending={pendingCount}>
          {OFFLINE_BODY}
        </OfflineNote>
      )}
      {!offline && stuck && <PendingLine className="mt-4" count={pendingCount} />}
    </Frame>
  );
}
