// 買い物リスト・買い物メモの型(30_architecture.md Interfaces §5)。DB の列との対応は lib/supabase/shopping.ts。
import type { GenreGroup } from "@/modules/stock/masters";
import type { RegistrationInput } from "@/modules/stock/registration";
import type { ItemKind, StockLevel } from "@/modules/stock/types";

/** 発生元(語彙 source)。recipe は将来(ST-L09)で、いまは作らない */
export type ShoppingSource = "regular" | "low" | "out" | "manual" | "recipe";

/** 最初のタブの名前 */
export const DEFAULT_TAB_NAME = "買い物リスト";
export const MAX_TABS = 10;
export const MAX_TAB_NAME = 20;
export const MAX_QUANTITY = 99;
/** サーバーの行が届けば必ず置き換わる、端末で作った行の更新時刻 */
export const EPOCH = "1970-01-01T00:00:00.000000+00:00";

/** 買い物リストのタブ(DB の shopping_tab の1行)。最初のタブの id は世帯の id と同じ */
export type ShoppingTab = {
  id: string;
  householdId: string;
  createdAt: string;
  updatedAt: string;
  name: string;
  /** このタブの買い物メモ */
  memo: string;
  deletedAt: string | null;
};
export type TabPatch = Partial<{ name: string; memo: string; deleted: boolean }>;

/** 買い物リストの1項目(DB の shopping_list の1行) */
export type ShoppingListEntry = {
  id: string;
  householdId: string;
  tabId: string;
  createdAt: string;
  updatedAt: string;
  /** 自動の行が指す品物。手入力の行は null(名前の一致で品物として扱う) */
  itemId: string | null;
  name: string;
  source: ShoppingSource;
  isChecked: boolean;
  /** 買う個数(1〜99)。在庫登録の個数には使わない */
  quantity: number;
  /** タブの中の並び(小さい順) */
  sortOrder: number;
  /** 残量で管理の品物をチェックする前の残量(サーバーの trigger だけが書く) */
  prevStockLevel: StockLevel | null;
  /** 削除の印(サーバーの時刻) */
  deletedAt: string | null;
};

/** 端末が行に対して変えられる列(「その値にする」の形だけ。冪等)。deleted: true は削除の印、false は印を外す */
export type EntryPatch = Partial<{ isChecked: boolean; quantity: number; sortOrder: number; deleted: boolean }>;

/** 送信待ち行列の1件(ADR 0004 §3)。op は「その値にする」形だけ */
export type OutboxOp =
  | { seq: number; kind: "insert_entry"; id: string; tabId: string; name: string; itemId: string | null; source: ShoppingSource; sortOrder: number; at: string }
  /** name は積んだときの行の名前(通知の文のためだけ。サーバーには送らない)。前の版が端末に残した op には無い */
  | { seq: number; kind: "patch_entry"; id: string; patch: EntryPatch; at: string; name?: string }
  | { seq: number; kind: "set_memo"; tabId: string; body: string; at: string }
  | { seq: number; kind: "insert_tab"; id: string; name: string; at: string }
  | { seq: number; kind: "patch_tab"; id: string; patch: Pick<TabPatch, "name" | "deleted">; at: string; name?: string };
export type NewOutboxOp = OutboxOp extends infer T ? (T extends OutboxOp ? Omit<T, "seq"> : never) : never;

/** 品物の名前の写し(読むだけ。ADR 0004 §1)。手入力の候補と、「いつもの・減ったものを追加」に使う */
export type ItemName = {
  id: string;
  name: string;
  itemKind: ItemKind;
  /** いまボタンで足す理由(切れた・減った・いつもの)。null と無し(前の版の写し)は、足さない */
  autoSource?: "regular" | "low" | "out" | null;
  /** 食材のジャンル。無し(前の版の写し)は null と同じ */
  genreId?: string | null;
};

/** リストの中のまとまり。チェックした行は、ジャンルによらず最後の「チェック済み」に入る(OD-stock-route-04) */
export type ShoppingSection = { key: string; name: string; entries: ShoppingListEntry[] };

export type ShoppingSnapshot = {
  load: "loading" | "ready" | "error";
  connection: "online" | "offline" | "reconnecting";
  /** 生きているタブ(作った順)と、開いているタブ */
  tabs: ShoppingTab[];
  activeTabId: string | null;
  /** 開いているタブの行(削除の印を除く。並びの値の順) */
  entries: ShoppingListEntry[];
  /** entries を、ジャンルの順のまとまりに分けたもの(空のまとまりは無い) */
  sections: ShoppingSection[];
  /** まとまりの順(食材のジャンル・日用品・その他) */
  groups: GenreGroup[];
  /** 開いているタブの買い物メモ */
  memo: string;
  candidates: ItemName[];
  /** 「いつもの・減ったものを追加」で、開いているタブに足す数 */
  autoCount: number;
  /** 未同期の件数(L-20: 行列の宛先の数) */
  pendingCount: number;
  /** 端末に写しがあるか(まだ1度も同期していなければ false) */
  hasLocalCopy: boolean;
  /** 端末の写しの読み込み(init)が終わった。読めなかったときも true */
  localLoaded: boolean;
  /** このセッションで書いた買い物メモの保存の状態(docs/design/stock-feedback/) */
  memoSave: "idle" | "saving" | "on_device" | "sent";
  /** 買い物メモを打っている途中で、まだ送る時機が来ていない(打つのをやめて待っている間。「送れない」ではない) */
  memoWaiting: boolean;
};

/** 端末のデータ(写しと行列)への1回の書き込み。1つのトランザクションでまとめる */
export type LocalChange = {
  list?: ShoppingListEntry[];
  tabs?: ShoppingTab[];
  activeTabId?: string;
  cursor?: string | null;
  candidates?: ItemName[];
  groups?: GenreGroup[];
  /** seq は store が付ける(写しの最大 + 1) */
  outboxAdd?: OutboxOp[];
  outboxPut?: OutboxOp[];
  outboxRemove?: number[];
};

export interface ShoppingLocal {
  load(): Promise<{ list: ShoppingListEntry[]; tabs: ShoppingTab[]; activeTabId: string | null; outbox: OutboxOp[]; candidates: ItemName[]; groups: GenreGroup[]; cursor: string | null }>;
  commit(change: LocalChange): Promise<void>;
  /** ログアウト(L-19) */
  clear(): Promise<void>;
}

/** 在庫登録のカード(30 Interfaces §8) */
export type CheckInCard =
  | { kind: "count"; entry: ShoppingListEntry; itemId: string }
  | { kind: "new"; entry: ShoppingListEntry };
export type CheckInPlan = { cards: CheckInCard[]; levelEntries: ShoppingListEntry[] };

export type CheckInSubmission = { entryId: string; input: RegistrationInput };
export type CheckInResult =
  | { ok: true }
  | { ok: false; reason: "offline" | "network" | "timeout" | "unknown" | "conflict" | "forbidden" | "not_found" | "name_taken" | "validation"; failedEntryId: string | null; done: number };
