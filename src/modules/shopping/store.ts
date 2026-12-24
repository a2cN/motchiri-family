import * as realApi from "@/lib/supabase/shopping";
import type { ShoppingApi } from "@/lib/supabase/shopping";
import { subscribeShopping as realSubscribe, type ChannelStatus, type ShoppingChange } from "@/lib/supabase/realtime";
import type { StockFailure, StockResult } from "@/lib/supabase/stock";
import { cmpTs } from "@/lib/timestamp";
import { TimeoutError, withTimeout } from "@/lib/timing";
import type { RegisterResult, ShoppingHooks, UndoHandle } from "@/modules/stock/store";
import type { RegistrationInput } from "@/modules/stock/registration";
import { MemoryShoppingLocal } from "./memory-local";
import { applyOps, coalesce, dependents, pendingCount, resendDelay } from "./outbox";
import { autoItems, checkedEntries, listView, tabView } from "./list-view";
import { planMove } from "./reorder";
import {
  DEFAULT_TAB_NAME, EPOCH, MAX_QUANTITY, MAX_TABS, MAX_TAB_NAME,
  type CheckInResult, type CheckInSubmission, type EntryPatch, type ItemName, type NewOutboxOp, type OutboxOp, type ShoppingListEntry, type ShoppingLocal,
  type ShoppingSnapshot, type ShoppingSource, type ShoppingTab,
} from "./types";

// 買い物リストと買い物メモの状態の入れ物(30_architecture.md Interfaces §6)。React の外の小さなクラスで、useSyncExternalStore で画面とつなぐ。
// 書き込みの入口は enqueue だけ(決まり 1)。画面の値 = 写し + 行列を順に当てたもの(決まり 2)。送信は「行列を古い順に1件ずつ → 差分の取り込み」(決まり 4〜6)。
// part 1 の端末のデータは記憶の中(MemoryShoppingLocal)。part 2 で Dexie に載せ替える(ShoppingLocal の実体を替えるだけ)。

export const SHOPPING_REQUEST_TIMEOUT_MS = 10_000;
/** 差分の取り込みの重なり(L-13)。トランザクションの始まりの時刻で付く updated_at の取り違えを吸収する */
export const PULL_OVERLAP_MS = 60_000;
const POLL_INTERVAL_MS = 30_000;
/** 拒まれた送信の名前がどうしても分からないときの名詞(OD-stock-feedback-11 A: 「買い物リストを保存できませんでした」) */
export const UNKNOWN_ENTRY_NAME = "買い物リスト";
/** メモは打つたびに送らない(最後の1つにまとめて送る) */
const MEMO_FLUSH_DELAY_MS = 600;

export type ShoppingFailureNotice = { kind: "save_failed" | "undo_failed"; itemName: string };
export type AddResult = { ok: true } | { ok: false; reason: "empty" | "duplicate"; name: string };
export type TabResult = { ok: true } | { ok: false; reason: "empty" | "limit" };
export type ShoppingSubscribeFn = (
  householdId: string,
  onChange: (change: ShoppingChange) => void,
  onStatus: (status: ChannelStatus) => void,
) => () => void;
export type ShoppingDeps = {
  api?: ShoppingApi;
  local?: ShoppingLocal;
  subscribe?: ShoppingSubscribeFn;
  now?: () => Date;
  newId?: () => string;
  timeoutMs?: number;
  isOnline?: () => boolean;
};

export class ShoppingStore implements ShoppingHooks {
  private readonly api: ShoppingApi;
  private readonly local: ShoppingLocal;
  private readonly subscribeChannel: ShoppingSubscribeFn;
  private readonly now: () => Date;
  private readonly newId: () => string;
  private readonly timeoutMs: number;

  private copy = new Map<string, ShoppingListEntry>();
  private tabCopy = new Map<string, ShoppingTab>();
  /** 開いていたタブ(端末ごと)。消えていたら先頭のタブを開く */
  private savedTabId: string | null = null;
  /** 拒まれたメモの文。次に打つまで入力欄に残す(OD-stock-feedback-13) */
  private memoDrafts = new Map<string, string>();
  private outbox: OutboxOp[] = [];
  private cursor: string | null = null;
  private candidates: ItemName[] = [];
  private nextSeq = 1;
  private lockedSeq: number | null = null;
  /** 端末の写しの読み込みが終わった(F7) */
  private localLoaded = false;
  /** このセッションでメモを書いたタブ(自動保存の表示。拒まれたら外す) */
  private memoTouched = new Set<string>();
  /** 端末に書き終えた set_memo の seq */
  private memoOnDevice = new Set<number>();
  /** 続けて送れなかった回数(F8)と、送り直しのタイマー */
  private sendFailures = 0;
  private resendTimer: ReturnType<typeof setTimeout> | null = null;

  private load: "loading" | "ready" | "error" = "loading";
  private connection: ShoppingSnapshot["connection"];
  private listeners = new Set<() => void>();
  private failureListeners = new Set<(n: ShoppingFailureNotice) => void>();
  private snapshot: ShoppingSnapshot;
  private dirty = true;

  private started = false;
  private stopped = false;
  /** 端末の写しの読み込み(init)が済むまで、送る・取り込むを始めない(読み込みが終わる前の取り込みの cursor を、読み込みの値で上書きしない) */
  private initDone: Promise<void> = Promise.resolve();
  private syncPromise: Promise<void> | null = null;
  private syncAgain = false;
  private commitChain: Promise<void> = Promise.resolve();
  private memoTimer: ReturnType<typeof setTimeout> | null = null;
  private unsubscribeChannel: (() => void) | null = null;
  private interval: ReturnType<typeof setInterval> | null = null;
  private cleanups: Array<() => void> = [];

  constructor(private readonly householdId: string, deps: ShoppingDeps = {}) {
    this.api = deps.api ?? realApi;
    this.local = deps.local ?? new MemoryShoppingLocal();
    this.subscribeChannel = deps.subscribe ?? realSubscribe;
    this.now = deps.now ?? (() => new Date());
    this.newId = deps.newId ?? (() => crypto.randomUUID());
    this.timeoutMs = deps.timeoutMs ?? SHOPPING_REQUEST_TIMEOUT_MS;
    const isOnline = deps.isOnline ?? (() => (typeof navigator === "undefined" ? true : navigator.onLine));
    this.connection = isOnline() ? "online" : "offline";
    this.snapshot = this.build();
  }

  // ---- 画面とのつなぎ ----
  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };
  getSnapshot = (): ShoppingSnapshot => {
    if (this.dirty) {
      this.snapshot = this.build();
      this.dirty = false;
    }
    return this.snapshot;
  };
  onFailure(listener: (n: ShoppingFailureNotice) => void): () => void {
    this.failureListeners.add(listener);
    return () => {
      this.failureListeners.delete(listener);
    };
  }
  private notify(n: ShoppingFailureNotice): void {
    for (const l of this.failureListeners) l(n);
  }
  private emit(): void {
    this.dirty = true;
    for (const l of this.listeners) l();
  }
  private view(): { list: ShoppingListEntry[]; tabs: ShoppingTab[] } {
    return applyOps([...this.copy.values()], [...this.tabCopy.values()], this.outbox, this.householdId);
  }
  /** 出すタブと、開いているタブ・その行 */
  private open(): { tabs: ShoppingTab[]; active: ShoppingTab | null; entries: ShoppingListEntry[] } {
    const v = this.view();
    const onlyLocal = (rows: Array<{ id: string }>, copy: Map<string, unknown>) => new Set(rows.filter((x) => !copy.has(x.id)).map((x) => x.id));
    const tabs = tabView(v.tabs, onlyLocal(v.tabs, this.tabCopy));
    const active = tabs.find((t) => t.id === this.savedTabId) ?? tabs[0] ?? null;
    return { tabs, active, entries: listView(v.list, active?.id ?? null, onlyLocal(v.list, this.copy)) };
  }
  private build(): ShoppingSnapshot {
    const { tabs, active, entries } = this.open();
    return {
      load: this.load,
      connection: this.connection,
      tabs,
      activeTabId: active?.id ?? null,
      entries,
      memo: active ? (this.memoDrafts.get(active.id) ?? active.memo) : "",
      candidates: this.candidates,
      autoCount: autoItems(this.candidates, entries).length,
      pendingCount: pendingCount(this.outbox),
      hasLocalCopy: this.cursor !== null,
      localLoaded: this.localLoaded,
      memoSave: this.memoSaveState(active?.id),
      memoWaiting: this.memoTimer !== null,
    };
  }
  /** 自動保存の表示の状態。行列の最新の set_memo が端末に書けたか、サーバーが受け取ったか */
  private memoSaveState(tabId: string | undefined): ShoppingSnapshot["memoSave"] {
    if (!tabId || !this.memoTouched.has(tabId)) return "idle";
    const latest = [...this.outbox].reverse().find((o) => o.kind === "set_memo" && o.tabId === tabId);
    if (!latest) return "sent";
    return this.memoOnDevice.has(latest.seq) ? "on_device" : "saving";
  }
  /** 写しへの書き込み(順番どおりに1つずつ)。失敗しても画面は止めない(端末のデータは補助。正本はサーバー) */
  private persist(change: Parameters<ShoppingLocal["commit"]>[0]): void {
    this.commitChain = this.commitChain
      .then(() => this.local.commit(change))
      .then(
        () => {
          // 端末に書き終えた set_memo を控える(書き込みが失敗したら控えない = 自動保存の表示は「書けた」と言わない)
          let wrote = false;
          for (const o of [...(change.outboxAdd ?? []), ...(change.outboxPut ?? [])]) {
            if (o.kind === "set_memo") {
              this.memoOnDevice.add(o.seq);
              wrote = true;
            }
          }
          if (wrote) this.emit();
        },
        () => undefined,
      );
  }

  // ---- 開始と終了 ----
  start(): void {
    if (this.started) return;
    this.started = true;
    this.stopped = false;
    this.unsubscribeChannel = this.subscribeChannel(
      this.householdId,
      (change) => this.applyChange(change),
      (status) => this.onChannelStatus(status),
    );
    if (typeof window !== "undefined") {
      const onOnline = () => this.setOnline(true);
      const onOffline = () => this.setOnline(false);
      const onVisible = () => {
        if (document.visibilityState === "visible") this.syncFresh();
      };
      window.addEventListener("online", onOnline);
      window.addEventListener("offline", onOffline);
      document.addEventListener("visibilitychange", onVisible);
      this.cleanups.push(
        () => window.removeEventListener("online", onOnline),
        () => window.removeEventListener("offline", onOffline),
        () => document.removeEventListener("visibilitychange", onVisible),
      );
    }
    this.interval = setInterval(() => void this.syncIfOnline(), POLL_INTERVAL_MS);
    this.initDone = this.init();
    void this.initDone;
  }
  stop(): void {
    this.stopped = true;
    this.started = false;
    if (this.memoTimer) clearTimeout(this.memoTimer);
    this.memoTimer = null;
    this.clearResend();
    this.unsubscribeChannel?.();
    this.unsubscribeChannel = null;
    if (this.interval) clearInterval(this.interval);
    this.interval = null;
    for (const c of this.cleanups) c();
    this.cleanups = [];
  }
  /** 読み込みの失敗からの「もう一度」 */
  reload(): void {
    if (this.load === "error") {
      this.load = "loading";
      this.emit();
    }
    void this.syncIfOnline();
  }
  /** ログアウト(L-19): 端末の写しと行列を消す */
  async clearLocal(): Promise<void> {
    await this.commitChain;
    await this.local.clear();
  }

  private async init(): Promise<void> {
    // 端末のデータが読めなくても動く(正本はサーバー。写しなしの状態で始める)
    const saved = await this.local.load().catch(() => ({ list: [], tabs: [], activeTabId: null, outbox: [], candidates: [], cursor: null }) as Awaited<ReturnType<ShoppingLocal["load"]>>);
    if (this.stopped) return;
    for (const e of saved.list) if (!this.copy.has(e.id)) this.copy.set(e.id, e);
    for (const t of saved.tabs) if (!this.tabCopy.has(t.id)) this.tabCopy.set(t.id, t);
    this.savedTabId ??= saved.activeTabId;
    // init の前に enqueue された op があれば、その後ろに並べる
    const added = this.outbox;
    this.outbox = [...saved.outbox, ...added];
    this.nextSeq = Math.max(this.nextSeq, ...this.outbox.map((o) => o.seq + 1));
    if (this.candidates.length === 0) this.candidates = saved.candidates;
    this.cursor ??= saved.cursor;
    if (this.cursor !== null) this.load = "ready";
    this.localLoaded = true;
    this.emit();
    void this.syncIfOnline();
  }

  setOnline(online: boolean): void {
    if (online) {
      if (this.connection === "offline") {
        this.connection = "online";
        this.emit();
      }
      this.syncFresh();
    } else {
      this.clearResend();
      if (this.connection !== "offline") {
        this.connection = "offline";
        this.emit();
      }
    }
  }
  private onChannelStatus(status: ChannelStatus): void {
    if (this.stopped) return;
    if (status === "subscribed") {
      if (this.connection === "reconnecting") {
        this.connection = "online";
        this.emit();
      }
      this.syncFresh();
    } else if ((status === "reconnecting" || status === "denied") && this.connection === "online") {
      this.connection = "reconnecting";
      this.emit();
    }
  }

  // ---- 同期(決まり 4〜6): いつも「行列を送る → 差分を取り込む」。同時に2つ走らせない ----
  /** いま同期する(送る → 取り込む)。オフラインなら何もしない。テストと「もう一度」から使う */
  syncNow(): Promise<void> {
    return this.syncIfOnline();
  }
  /** 電波の復帰・画面の再表示・再購読のきっかけ: 送り直しの間隔を数え直して、すぐ同期する(F8) */
  private syncFresh(): Promise<void> {
    this.sendFailures = 0;
    return this.syncIfOnline();
  }
  private clearResend(): void {
    if (this.resendTimer) clearTimeout(this.resendTimer);
    this.resendTimer = null;
  }
  private syncIfOnline(): Promise<void> {
    if (this.stopped || this.connection === "offline") return Promise.resolve();
    return this.sync();
  }
  private sync(): Promise<void> {
    // どのきっかけの同期も、待っている送り直しより優先する(終わりに、送れなければまた置く)
    this.clearResend();
    if (this.syncPromise) {
      this.syncAgain = true;
      return this.syncPromise;
    }
    const run = (async () => {
      try {
        await this.initDone;
        let sent: "done" | "blocked";
        do {
          this.syncAgain = false;
          sent = await this.flush();
          await this.pull();
        } while (this.syncAgain && !this.stopped && this.connection !== "offline");
        // 通信の失敗・時間切れで送れなかった: 3 秒から倍々(上限 30 秒)で送り直す(F8)。拒まれた op は行列から消えるので置かない
        if (sent === "blocked" && !this.stopped && this.connection !== "offline") {
          this.sendFailures += 1;
          this.resendTimer = setTimeout(() => void this.syncIfOnline(), resendDelay(this.sendFailures));
        }
      } finally {
        this.syncPromise = null;
      }
    })();
    this.syncPromise = run;
    return run;
  }

  private async run<T>(fn: (signal: AbortSignal) => Promise<StockResult<T>>): Promise<StockResult<T>> {
    try {
      return await withTimeout(fn, this.timeoutMs);
    } catch (e) {
      return { ok: false, reason: e instanceof TimeoutError ? "timeout" : "unknown" };
    }
  }

  /** 行列を古い順に1件ずつ送る。通信の失敗は止めて残す("blocked")。拒まれた op は捨てて知らせる(行列が永久に詰まらないため) */
  private async flush(): Promise<"done" | "blocked"> {
    while (!this.stopped && this.connection !== "offline") {
      const op = this.outbox[0];
      if (!op) return "done";
      this.lockedSeq = op.seq;
      const result = await this.send(op);
      this.lockedSeq = null;
      if (result.ok) {
        this.sendFailures = 0;
        this.dropOps(result.duplicate ? [op.seq, ...dependents(this.outbox, op)] : [op.seq], result.rows, result.tabs);
        continue;
      }
      if (result.reason === "network" || result.reason === "timeout") return "blocked";
      // 拒まれた(F5): 名前は行列から消す前に引く。同じ行・同じタブの後続の変更も同じ理由で拒まれるので取り下げて、知らせは1回(AC-04)
      const name = this.nameOfOp(op);
      if (op.kind === "set_memo" && !this.outbox.some((o) => o.kind === "set_memo" && o.tabId === op.tabId && o.seq !== op.seq)) {
        this.memoTouched.delete(op.tabId);
        this.memoDrafts.set(op.tabId, op.body);
      }
      this.dropOps([op.seq, ...dependents(this.outbox, op)], []);
      this.notify({ kind: "save_failed", itemName: name });
    }
    return "done";
  }
  private dropOps(seqs: number[], rows: ShoppingListEntry[], tabs: ShoppingTab[] = []): void {
    const gone = new Set(seqs);
    this.outbox = this.outbox.filter((o) => !gone.has(o.seq));
    for (const r of rows) this.copy.set(r.id, r);
    for (const t of tabs) this.tabCopy.set(t.id, t);
    this.persist({ list: rows, tabs, outboxRemove: seqs });
    this.emit();
  }
  private nameOfOp(op: OutboxOp): string {
    if (op.kind === "insert_entry" || op.kind === "insert_tab") return op.name;
    if (op.kind === "set_memo") return "買い物メモ";
    const rows: Array<{ id: string; name: string }> = op.kind === "patch_tab" ? this.view().tabs : this.view().list;
    return op.name ?? rows.find((e) => e.id === op.id)?.name ?? UNKNOWN_ENTRY_NAME;
  }
  private async send(op: OutboxOp): Promise<{ ok: true; rows: ShoppingListEntry[]; tabs?: ShoppingTab[]; duplicate?: boolean } | { ok: false; reason: StockFailure }> {
    const { householdId } = this;
    // 足した行・タブは次の取り込みで届く。それまで消えないよう、端末で作ったものを写しに入れる(更新時刻が古いので、届けば置き換わる)
    const made = () => {
      const m = applyOps([], [], [op], householdId);
      return { rows: m.list.map((e) => ({ ...e, updatedAt: EPOCH })), tabs: m.tabs.map((t) => ({ ...t, updatedAt: EPOCH })) };
    };
    if (op.kind === "insert_entry") {
      const { id, tabId, itemId, name, source, sortOrder } = op;
      const r = await this.run((s) => this.api.insertEntry({ id, householdId, tabId, itemId, name, source, sortOrder }, s));
      if (!r.ok) return r;
      // 同じタブに同じ品物を、もう1台が先に足していた: こちらの行は引っ込める(先の行が取り込みで届く)
      return r.value === "duplicate" ? { ok: true, rows: [], duplicate: true } : { ok: true, ...made() };
    }
    if (op.kind === "insert_tab") {
      const r = await this.run((s) => this.api.insertTab({ id: op.id, householdId, name: op.name }, s));
      return r.ok ? { ok: true, ...made() } : r;
    }
    if (op.kind === "patch_entry") {
      const r = await this.run((s) => this.api.patchEntry(op.id, op.patch, s));
      return r.ok ? { ok: true, rows: this.newer([r.value], this.copy) } : r;
    }
    const r = await this.run((s) => (op.kind === "patch_tab" ? this.api.patchTab(op.id, op.patch, s) : this.api.patchTab(op.tabId, { memo: op.body }, s)));
    return r.ok ? { ok: true, rows: [], tabs: this.newer([r.value], this.tabCopy) } : r;
  }
  /** 写しより新しい行だけ(古い知らせで巻き戻さない) */
  private newer<T extends { id: string; updatedAt: string }>(rows: T[], copy: Map<string, T>): T[] {
    return rows.filter((r) => {
      const cur = copy.get(r.id);
      return !cur || cmpTs(r.updatedAt, cur.updatedAt) >= 0;
    });
  }

  /** 差分の取り込み(決まり 5)。cursor が無ければ全部 */
  private async pull(): Promise<void> {
    if (this.stopped || this.connection === "offline") return;
    let since: string | null = null;
    if (this.cursor !== null) {
      const ms = Date.parse(this.cursor);
      since = Number.isNaN(ms) ? null : new Date(ms - PULL_OVERLAP_MS).toISOString();
    }
    const [list, tabs] = await Promise.all([
      this.run((s) => this.api.fetchList(this.householdId, since, s)),
      this.run((s) => this.api.fetchTabs(this.householdId, since, s)),
    ]);
    if (this.stopped) return;
    if (!list.ok || !tabs.ok) {
      if (this.load !== "ready") {
        this.load = "error";
        this.emit();
      }
      return;
    }
    const changed = this.newer(list.value, this.copy);
    for (const r of changed) this.copy.set(r.id, r);
    const changedTabs = this.newer(tabs.value, this.tabCopy);
    for (const t of changedTabs) this.tabCopy.set(t.id, t);
    let cursor = this.cursor;
    for (const { updatedAt: t } of [...list.value, ...tabs.value]) {
      if (cursor === null || cmpTs(t, cursor) > 0) cursor = t;
    }
    this.cursor = cursor;
    this.load = "ready";
    this.persist({ list: changed, tabs: changedTabs, cursor });
    this.emit();
  }

  /** Realtime の知らせ(決まり 7)。送っていない変更がある間は、画面の値は変わらない(view が行列を当てるので自然にそうなる) */
  private applyChange(change: ShoppingChange): void {
    if (this.stopped) return;
    if (change.table === "shopping_list") {
      const rows = this.newer([change.row], this.copy);
      for (const r of rows) this.copy.set(r.id, r);
      this.persist({ list: rows });
    } else {
      const tabs = this.newer([change.row], this.tabCopy);
      for (const t of tabs) this.tabCopy.set(t.id, t);
      this.persist({ tabs });
    }
    this.emit();
  }

  // ---- 書き込みの入口(決まり 1) ----
  private enqueue(op: NewOutboxOp): void {
    if (op.kind === "set_memo") {
      this.memoTouched.add(op.tabId);
      this.memoDrafts.delete(op.tabId);
    }
    const plan = coalesce(this.outbox, op, this.lockedSeq);
    const add: OutboxOp[] = plan.add ? [{ ...plan.add, seq: this.nextSeq++ } as OutboxOp] : [];
    const removed = new Set(plan.remove);
    const put = new Map(plan.put.map((o) => [o.seq, o]));
    this.outbox = [...this.outbox.filter((o) => !removed.has(o.seq)).map((o) => put.get(o.seq) ?? o), ...add];
    this.persist({ outboxAdd: add, outboxPut: plan.put, outboxRemove: plan.remove });
    const online = this.connection !== "offline";
    // 打っている途中の待ち(memoWaiting)は、画面に知らせる前に立てる(最初の1文字から「待っている」と見えるように)
    if (online && op.kind === "set_memo") {
      if (this.memoTimer) clearTimeout(this.memoTimer);
      this.memoTimer = setTimeout(() => {
        this.memoTimer = null;
        this.emit();
        void this.syncIfOnline();
      }, MEMO_FLUSH_DELAY_MS);
    }
    this.emit();
    if (online && op.kind !== "set_memo") void this.syncIfOnline();
  }
  private at(): string {
    return this.now().toISOString();
  }
  private entryOf(id: string): ShoppingListEntry | undefined {
    return this.view().list.find((e) => e.id === id);
  }

  // ---- 画面からの操作。すべて enqueue を通る。オフラインでも動く ----
  /** 行の列を、その値にする。行がもう無ければ何もしない */
  private patch(id: string, patch: EntryPatch): void {
    const e = this.entryOf(id);
    if (e) this.enqueue({ kind: "patch_entry", id, patch, at: this.at(), name: e.name });
  }
  /** 「元に戻す」(1回だけ動く) */
  private undoable(label: string, undo: () => void): UndoHandle {
    let undone = false;
    return {
      label,
      undo: () => {
        if (undone) return;
        undone = true;
        undo();
      },
    };
  }
  toggle(id: string): void {
    const e = this.entryOf(id);
    if (e) this.patch(id, { isChecked: !e.isChecked });
  }
  setQuantity(id: string, quantity: number): void {
    this.patch(id, { quantity: Math.min(MAX_QUANTITY, Math.max(1, Math.round(quantity))) });
  }
  /** 開いているタブの toIndex 番目に置く */
  move(id: string, toIndex: number): void {
    for (const m of planMove(this.open().entries, id, toIndex)) this.patch(m.id, { sortOrder: m.sortOrder });
  }
  /** 行を消す(削除の印)。「元に戻す」は印を外すだけ(並び・個数・チェックも戻る) */
  remove(id: string): UndoHandle | null {
    const e = this.entryOf(id);
    if (!e) return null;
    this.patch(id, { deleted: true });
    return this.undoable(`${e.name}を消しました`, () => this.patch(id, { deleted: false }));
  }
  /** 買ったもの(開いているタブのチェックした行)をまとめて消す(SL-17) */
  removeChecked(): UndoHandle | null {
    const ids = checkedEntries(this.open().entries).map((e) => e.id);
    if (ids.length === 0) return null;
    for (const id of ids) this.patch(id, { deleted: true });
    return this.undoable(`買ったもの${ids.length}件を消しました`, () => ids.forEach((id) => this.patch(id, { deleted: false })));
  }
  /** 開いているタブの一番下に足す */
  private insert(rows: Array<{ name: string; itemId: string | null; source: ShoppingSource }>): string[] {
    const { active, entries } = this.open();
    if (!active) return [];
    const last = entries.at(-1)?.sortOrder ?? 0;
    return rows.map((r, i) => {
      const id = this.newId();
      this.enqueue({ kind: "insert_entry", id, tabId: active.id, ...r, sortOrder: last + i + 1, at: this.at() });
      return id;
    });
  }
  /** 前後の空白を除く。空なら何もしない。開いているタブに同じ名前があれば足さない(stock-shopping 45 の決定 4 A) */
  addManual(raw: string): AddResult {
    const name = raw.trim();
    if (name === "" || name.length > 100) return { ok: false, reason: "empty", name };
    if (this.open().entries.some((e) => e.name === name)) return { ok: false, reason: "duplicate", name };
    this.insert([{ name, itemId: null, source: "manual" }]);
    return { ok: true };
  }
  /** いつもの・減ったものを、開いているタブに足す(OD-stock-lists-02 A) */
  addAuto(): UndoHandle | null {
    const items = autoItems(this.candidates, this.open().entries);
    if (items.length === 0) return null;
    const ids = this.insert(items.map((i) => ({ name: i.name, itemId: i.id, source: i.autoSource })));
    return this.undoable(`${ids.length}件を追加しました`, () => ids.forEach((id) => this.patch(id, { deleted: true })));
  }
  /** 開いているタブのメモ */
  setMemo(body: string): void {
    const tabId = this.open().active?.id;
    if (tabId) this.enqueue({ kind: "set_memo", tabId, body: body.slice(0, 10_000), at: this.at() });
  }

  // ---- タブ ----
  selectTab(id: string): void {
    this.savedTabId = id;
    this.persist({ activeTabId: id });
    this.emit();
  }
  /** 足して開く */
  addTab(raw: string): TabResult {
    const name = raw.trim();
    if (name === "" || name.length > MAX_TAB_NAME) return { ok: false, reason: "empty" };
    if (this.open().tabs.length >= MAX_TABS) return { ok: false, reason: "limit" };
    this.insertTab(name);
    return { ok: true };
  }
  private insertTab(name: string): string {
    const id = this.newId();
    this.enqueue({ kind: "insert_tab", id, name, at: this.at() });
    this.selectTab(id);
    return id;
  }
  private patchTab(id: string, patch: { name?: string; deleted?: boolean }): void {
    const t = this.view().tabs.find((x) => x.id === id);
    if (t) this.enqueue({ kind: "patch_tab", id, patch, at: this.at(), name: t.name });
  }
  renameTab(id: string, raw: string): TabResult {
    const name = raw.trim();
    if (name === "" || name.length > MAX_TAB_NAME) return { ok: false, reason: "empty" };
    this.patchTab(id, { name });
    return { ok: true };
  }
  /** タブを消して、左隣を開く。最後の1つなら、先に空の「買い物リスト」を足す(OD-stock-lists-06 A)。行には触れない(元に戻すと行ごと戻る) */
  removeTab(id: string): UndoHandle | null {
    const { tabs } = this.open();
    const index = tabs.findIndex((t) => t.id === id);
    if (index < 0) return null;
    const spare = tabs.length === 1 ? this.insertTab(DEFAULT_TAB_NAME) : null;
    if (!spare) this.selectTab(tabs[index === 0 ? 1 : index - 1].id);
    this.patchTab(id, { deleted: true });
    return this.undoable(`「${tabs[index].name}」を消しました`, () => {
      this.patchTab(id, { deleted: false });
      const v = this.view();
      const unused = spare !== null && !v.list.some((e) => e.tabId === spare && e.deletedAt === null) && !v.tabs.find((t) => t.id === spare)?.memo;
      if (unused) this.patchTab(spare, { deleted: true });
      this.selectTab(id);
    });
  }
  setCandidates(items: ItemName[]): void {
    const same = items.length === this.candidates.length && items.every((x, i) => x.id === this.candidates[i].id && x.name === this.candidates[i].name && x.autoSource === this.candidates[i].autoSource);
    if (same) return;
    this.candidates = items;
    this.persist({ candidates: items });
    this.emit();
  }

  // ---- 在庫登録(オンラインだけ。決まり 9・10) ----
  /**
   * (a) 行列を全部送る (b) 取り込む (c) カードごとに register、成功したカードの行はそのつど消す
   * (d) 最後に残量の行を消す (e) 取り込む。途中で失敗したら止める(登録済みのカードの行は消えているので、もう一度確定しても二重に入らない)。
   */
  async checkIn(args: {
    submissions: CheckInSubmission[];
    levelEntryIds: string[];
    register: (input: RegistrationInput) => Promise<RegisterResult>;
  }): Promise<CheckInResult> {
    let done = 0;
    if (this.connection === "offline") return { ok: false, reason: "offline", failedEntryId: null, done };
    await this.sync();
    if (this.outbox.length > 0) return { ok: false, reason: "network", failedEntryId: null, done };
    for (const sub of args.submissions) {
      const r = await args.register(sub.input);
      if (!r.ok) {
        await this.syncIfOnline();
        return { ok: false, reason: typeof r.reason === "string" ? r.reason : "validation", failedEntryId: sub.entryId, done };
      }
      const fin = await this.run((s) => this.api.finishCheckIn([sub.entryId], s));
      if (!fin.ok) return { ok: false, reason: fin.reason, failedEntryId: sub.entryId, done };
      this.markDeleted([sub.entryId]);
      done++;
    }
    const last = await this.run((s) => this.api.finishCheckIn(args.levelEntryIds, s));
    if (!last.ok) return { ok: false, reason: last.reason, failedEntryId: null, done };
    this.markDeleted(args.levelEntryIds);
    await this.syncIfOnline();
    return { ok: true };
  }
  /** 確定した行を、写しの上で消えたことにする(サーバーの行が届くまで。更新時刻は古いまま = 届けば置き換わる) */
  private markDeleted(ids: string[]): void {
    const rows: ShoppingListEntry[] = [];
    for (const id of ids) {
      const cur = this.copy.get(id);
      if (cur) rows.push({ ...cur, deletedAt: this.at() });
    }
    for (const r of rows) this.copy.set(r.id, r);
    this.persist({ list: rows });
    this.emit();
  }

  // ---- 品物の削除の控え(ShoppingHooks。R3-11、ADR 0010) ----
  linkedEntries(itemId: string, itemName: string): ShoppingListEntry[] {
    return this.view().list.filter((e) => e.deletedAt === null && (e.itemId === itemId || (e.itemId === null && e.name === itemName)));
  }
  async restoreEntries(rows: ShoppingListEntry[]): Promise<boolean> {
    if (this.connection === "offline") return false;
    const r = await this.run((s) => this.api.restoreEntries(rows.map((e) => ({ id: e.id, itemId: e.itemId })), s));
    await this.syncIfOnline();
    return r.ok;
  }
}
