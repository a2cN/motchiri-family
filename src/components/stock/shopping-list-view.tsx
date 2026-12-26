"use client";

import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { candidatesFor, checkedEntries, itemOf } from "@/modules/shopping/list-view";
import { MAX_TABS, type ItemName, type ShoppingListEntry } from "@/modules/shopping/types";
import { itemEmoji } from "@/modules/stock/emoji";
import { itemOnlyInput } from "@/modules/stock/registration";
import { SUPPLY_GROUP } from "@/modules/stock/masters";
import { shoppingMemoHref } from "@/modules/stock/routes";
import type { UndoHandle } from "@/modules/stock/store";
import { cn } from "cn";
import { EmptyState, MSG_OFFLINE, loadStateBody, notify } from "./bits";
import { Frame } from "./frame";
import { Pic, PlusIcon } from "./icons";
import { MemoEntryLink, MemoSaveNote, NoListCard, NoLocalCopyCard, OFFLINE_BODY, OfflineNote, PendingLine } from "./shopping-bits";
import { useShopping } from "./shopping-provider";
import { AFTER_REMOVE_MS, ShoppingRows } from "./shopping-rows";
import { TabMenu, TabNameForm, TabStrip } from "./shopping-tabs";
import { useAfterDelay, useStock } from "./stock-provider";

// 買い物リストの画面(見た目は正典 docs/design/ui-refresh/、動きは docs/design/stock-route/ と stock-lists/)。
// 題名の下にタブ。スマホ: メモの入口 + 入力欄(スクロールしても上に残る)+ リスト。iPad 以上: リストの上に入力、右にメモ。
// 品物・メモ・在庫登録は、開いているタブのもの。

const TITLE = "買い物リスト";
const H1 = "買い物";
/** まとめて載せた直後に反応しない長さ。0.5 秒おいた二度押しでも、載ったばかりの行にチェックが付いた(評価役 F1。チェックは残量を変える) */
const AFTER_AUTO_MS = 600;
const MSG_TAB_LIMIT = `リストは${MAX_TABS}個までです`;

/** 見えている方の入力欄にフォーカスを戻す(スマホは見出しの下、iPad 以上はリストの上) */
function focusVisibleInput() {
  const el = ["shopping-add-top", "shopping-add-row"].map((id) => document.getElementById(id)).find((e) => e && e.getClientRects().length > 0);
  el?.focus();
}

function AddForm({
  variant, name, setName, onAdd, candidates, pic,
}: {
  variant: "top" | "row";
  name: string;
  setName: (v: string) => void;
  onAdd: (v: string) => void;
  candidates: ItemName[];
  pic: (item: ItemName) => string;
}) {
  const id = `shopping-add-${variant}`;
  return (
    <div className={variant === "row" ? "relative hidden md:block" : "sticky top-visible z-10 -mx-5 bg-background px-5 pt-1 pb-1.5 md:hidden"}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          onAdd(name);
        }}
        className="relative"
      >
        <PlusIcon className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-accent-strong" />
        <Label htmlFor={id} className="sr-only">
          品物名
        </Label>
        <Input id={id} value={name} maxLength={100} placeholder="品物を追加" className={cn("pl-9.5", name.trim() !== "" && "pr-16")} onChange={(e) => setName(e.target.value)} autoComplete="off" enterKeyHint="done" />
        {name.trim() !== "" && (
          // ボタンを押しても入力欄のフォーカスを外さない(続けて入力できる)
          <Button type="submit" variant="ghost" size="text" className="absolute top-0 right-1 font-strong" onMouseDown={(e) => e.preventDefault()}>
            追加
          </Button>
        )}
      </form>
      <p className="sr-only" aria-live="polite">
        {candidates.length > 0 ? `候補 ${candidates.length}件` : ""}
      </p>
      {candidates.length > 0 && (
        <div className={cn("absolute top-full z-10 overflow-hidden rounded-lg bg-popover shadow-menu", variant === "top" ? "inset-x-5" : "inset-x-0 mt-1.5")} aria-label="品物名の候補" role="group">
          <ul>
            {candidates.map((m) => (
              <li key={m.id} className="border-t border-border first:border-t-0">
                <button
                  type="button"
                  className="press flex min-h-11.5 w-full items-center gap-2.5 px-3 text-left text-base text-foreground outline-none focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => onAdd(m.name)}
                >
                  <Pic size="sm">{pic(m)}</Pic>
                  {m.name}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

export function ShoppingListView() {
  const { store, snapshot } = useShopping();
  const { store: stock, snapshot: stockSnap } = useStock();
  const { load, connection, hasLocalCopy, localLoaded, tabs, activeTabId, entries, sections, groups, memo, memoSave, memoWaiting, candidates, autoCount, pendingCount } = snapshot;
  const offline = connection === "offline";
  const [name, setName] = useState("");
  const [naming, setNaming] = useState<"new" | "rename" | null>(null);
  // ボタンやカードが消えて下の物が動いた直後は、二度押しの2回目を、そこへ来た物に効かせない。
  // 押した時刻(timeStamp)で比べる(描画が遅れても、間隔を正しく測る)。品物名の入力欄は止めない
  const quietUntil = useRef(0);
  const quiet = (ms: number) => {
    quietUntil.current = performance.now() + ms;
  };
  const swallow = (e: React.MouseEvent) => {
    if (e.timeStamp >= quietUntil.current || (e.target as Element).closest("form")) return;
    e.preventDefault();
    e.stopPropagation();
  };
  // 打っている間の待ち(memoWaiting)は「送れない」ではないので数えない(評価役 F2。iPad は横の欄でメモを打つ)
  const stuck = useAfterDelay(pendingCount > 0 && connection === "online" && !memoWaiting, 1000);

  const frame = { level: "top", active: "shopping-list", title: H1, wide: true } as const;

  // 電波が無く、端末に写しも無い(ローカルが空。45 の決定 3 の A: 専用のカード。リスト・入力欄は出さない)。
  // 端末の写しの読み込みが終わるまでは出さない(写しがあるのに一瞬出るのを避ける。読み込み中と同じ扱い)
  if (offline && localLoaded && !hasLocalCopy) {
    return (
      <Frame {...frame}>
        <NoLocalCopyCard noun={TITLE} onRetry={() => store.reload()} className="mt-4 max-w-[680px]" />
      </Frame>
    );
  }
  const state = loadStateBody({ load, offline: false, noun: TITLE, onRetry: () => store.reload(), className: "mt-4 max-w-[680px]" });
  if (state !== null) return <Frame {...frame}>{state}</Frame>;

  const tab = tabs.find((t) => t.id === activeTabId);
  const tabName = tab?.name ?? TITLE;
  const picOf = (i: ItemName) => itemEmoji(i.name, i.itemKind === "supply" ? null : groups.find((g) => g.id !== null && g.id === i.genreId)?.name, i.itemKind);
  const matches = candidatesFor(name, candidates);

  const add = (value: string) => {
    const r = store.addManual(value);
    if (r.ok) {
      setName("");
      return;
    }
    if (r.reason === "duplicate") {
      // 足さずに入力欄に残す(45 の決定 4 A)
      notify(`「${r.name}」は、もうリストにあります`);
      focusVisibleInput();
    }
  };
  /** 「元に戻す」の付いた通知 */
  const undoable = (handle: UndoHandle | null) => {
    if (handle) notify(handle.label, { label: "元に戻す", onClick: handle.undo });
  };
  const closeNaming = () => {
    setNaming(null);
    quiet(AFTER_REMOVE_MS);
  };
  const addAuto = () => {
    quiet(AFTER_AUTO_MS);
    undoable(store.addAuto());
  };
  const submitTabName = (value: string) => {
    const r = naming === "rename" && tab ? store.renameTab(tab.id, value) : store.addTab(value);
    if (r.ok) closeNaming();
    else if (r.reason === "limit") notify(MSG_TAB_LIMIT);
  };
  const removeTab = (id: string) => {
    setNaming(null);
    undoable(store.removeTab(id));
  };
  /** 行のジャンル。品物として覚える(在庫は増やさない)。知らない品物は、ここで品物を作る(OD-stock-route-02) */
  const setGenre = (entry: ShoppingListEntry, key: string) => {
    const group = groups.find((g) => g.key === key);
    if (!group) return;
    const done = () => notify(`${entry.name}を「${group.name}」に入れました`);
    const item = itemOf(entry, candidates);
    if (item) {
      if (group.id === null) return;
      stock.setItemGenre(item.id, group.id);
      done();
      return;
    }
    const kind = key === SUPPLY_GROUP.key ? "supply" : "food";
    done();
    void stock.register(itemOnlyInput({ kind, name: entry.name, genreId: group.id, supplyGenre: null, today: stockSnap.today })).then((r) => {
      if (!r.ok) notify(r.reason === "network" ? MSG_OFFLINE : `${entry.name}のジャンルを保存できませんでした`);
    });
  };
  const checkedCount = checkedEntries(entries).length;
  const leftCount = entries.length - checkedCount;
  const auto = autoCount > 0 && (
    <Button type="button" className="h-11 w-full rounded-field text-sm" onClick={addAuto}>
      いつもの・減ったものを追加({autoCount}件)
    </Button>
  );

  const namingCard = naming && <TabNameForm key={naming === "rename" ? activeTabId : "new"} initial={naming === "rename" ? tabName : null} onSubmit={submitTabName} onCancel={closeNaming} />;
  // リストが1つも無い(OD-stock-route-06): 入力欄・メモ・⋯ も出さない
  if (!tab) {
    return (
      <Frame {...frame}>
        {namingCard || (
          <div onClickCapture={swallow}>
            <NoListCard
              action={
                <Button type="button" onClick={() => setNaming("new")}>
                  リストを作る
                </Button>
              }
            />
          </div>
        )}
      </Frame>
    );
  }

  return (
    <Frame
      {...frame}
      titleNote={leftCount > 0 ? `あと${leftCount}件` : undefined}
      actions={<TabMenu checkedCount={checkedCount} onRename={() => setNaming("rename")} onRemove={() => removeTab(tab.id)} />}
    >
      <TabStrip
        tabs={tabs}
        activeId={activeTabId}
        onSelect={(id) => {
          store.selectTab(id);
          setNaming(null);
        }}
        onNew={() => (tabs.length >= MAX_TABS ? notify(MSG_TAB_LIMIT) : setNaming("new"))}
      />
      {namingCard}
      <MemoEntryLink href={shoppingMemoHref()} body={memo} className="md:hidden" />
      <AddForm variant="top" name={name} setName={setName} onAdd={add} candidates={matches} pic={picOf} />
      {/* 下の余白: 通知が出ている間も、最後の行まで送って見られる */}
      <div onClickCapture={swallow} className="pb-20 md:grid md:grid-cols-[1fr_16rem] md:gap-7 lg:grid-cols-[1fr_18.125rem]">
        <div>
          <AddForm variant="row" name={name} setName={setName} onAdd={add} candidates={matches} pic={picOf} />
          {/* 電波の知らせは左の列の中。出入りしても、iPad で打っている右のメモの欄が動かない */}
          {offline && (
            <OfflineNote className="mt-3" pending={pendingCount}>
              {OFFLINE_BODY}
            </OfflineNote>
          )}
          {!offline && stuck && <PendingLine className="mt-3" count={pendingCount} />}
          {entries.length === 0 && (
            <EmptyState pic="🧺" title={`「${tabName}」は空です`} action={auto || undefined}>
              上の欄から品物を追加できます。
            </EmptyState>
          )}
          <ShoppingRows
            key={activeTabId}
            sections={sections}
            items={candidates}
            groups={groups}
            offline={offline || stockSnap.connection === "offline" || stockSnap.load !== "ready"}
            beforeChecked={entries.length > 0 && auto && <div className="mt-3">{auto}</div>}
            onRemoveChecked={() => undoable(store.removeChecked())}
            onGenre={setGenre}
            onToggle={(id) => store.toggle(id)}
            onRemove={(id) => undoable(store.remove(id))}
            onQuantity={(id, q) => store.setQuantity(id, q)}
            onMove={(id, to) => store.move(id, to)}
          />
        </div>
        <section className="hidden min-h-100 flex-col rounded-lg bg-grouped px-4.5 py-4 md:flex">
          {/* 保存の表示は題名の下の行。横に並べると、文の長さで折り返して、打っている欄が動く */}
          <h2 className="text-base font-strong">買い物メモ</h2>
          <MemoSaveNote state={memoSave} className="text-xs" />
          <Textarea key={activeTabId} aria-label="買い物メモ" className="mt-2.5 min-h-56 flex-1" value={memo} maxLength={10_000} onChange={(e) => store.setMemo(e.target.value)} />
        </section>
      </div>
    </Frame>
  );
}
