import * as realApi from "@/lib/supabase/chores";
import type { ChoreResult } from "@/lib/supabase/chores";
import { subscribeTables, type ChannelStatus } from "@/lib/supabase/realtime";
import { cmpTs } from "@/lib/timestamp";
import { withTimeout } from "@/lib/timing";
import { todayInJst } from "@/modules/stock/dates";
import type { Chore, ChoreData, ChoreLog, ChorePatches, ChoreTable, ChoreTables, Interval, Note } from "./types";

// やることと覚書の状態の入れ物。React の外のクラスで、useSyncExternalStore で画面とつなぐ(倉庫の store と同じ使い方)。
// 画面の値 = サーバーから受け取った行(server)に、まだ送り終えていない操作(ops)を順に当てたもの。
//  - 押したら保存を待たずに画面が変わる(UX-03)。操作は1つずつ順に送り、失敗したらその操作を捨てる = 画面が元に戻る
//  - 電波が無いときは変えられない(在庫と同じ。端末に送信待ちは残さない)

export const REQUEST_TIMEOUT_MS = 10_000;
const TODAY_INTERVAL_MS = 60_000;
const TABLES = ["chore", "chore_log", "note"] as const satisfies readonly ChoreTable[];

type Raw = Parameters<Parameters<typeof subscribeTables>[2]>[0];
type AnyRow = ChoreTables[ChoreTable];
type Rows = Record<ChoreTable, Map<string, AnyRow>>;
/** needs: この id の行を足せなかったら、一緒に取りやめる */
type Op = { needs?: string } & (
  | { kind: "insert"; table: ChoreTable; id: string; label: string; row: AnyRow }
  | { kind: "patch"; table: ChoreTable; id: string; label: string; patch: Record<string, unknown> }
  | { kind: "delete"; table: ChoreTable; id: string; label: string }
);

export type ChoreSnapshot = {
  load: "loading" | "ready" | "error";
  offline: boolean;
  /** 日本時間の今日 */
  today: string;
  data: ChoreData;
  /** まだ送り終えていない操作がある */
  saving: boolean;
};
/** gone: 相手が先に消していた / save_failed: 保存できず、画面を元に戻した */
export type ChoreFailure = { kind: "gone" | "save_failed"; label: string };

export type ChoreApi = Pick<typeof realApi, "fetchChoreData" | "insertChoreRow" | "updateChoreRow" | "deleteChoreRow">;
export type ChoreStoreDeps = {
  api?: ChoreApi;
  subscribe?: typeof subscribeTables;
  now?: () => Date;
  newId?: () => string;
  timeoutMs?: number;
  isOnline?: () => boolean;
};

const emptyRows = (): Rows => ({ chore: new Map(), chore_log: new Map(), note: new Map() });

export class ChoreStore {
  private readonly api: ChoreApi;
  private readonly subscribeChannel: typeof subscribeTables;
  private readonly now: () => Date;
  private readonly newId: () => string;
  private readonly timeoutMs: number;

  private readonly server = emptyRows();
  private ops: Op[] = [];
  private sending = false;
  /** 行ごとの、最後に変わった順番。読み込みの間に変わった行を、古い読み込みの結果で戻さないため */
  private readonly touched = new Map<string, number>();
  private seq = 0;

  private load: ChoreSnapshot["load"] = "loading";
  private offline: boolean;
  private today: string;
  private snapshot: ChoreSnapshot | null = null;
  private readonly listeners = new Set<() => void>();
  private readonly failureListeners = new Set<(f: ChoreFailure) => void>();

  private started = false;
  private fetching = false;
  private fetchAgain = false;
  private cleanups: Array<() => void> = [];

  constructor(private readonly householdId: string, deps: ChoreStoreDeps = {}) {
    this.api = deps.api ?? realApi;
    this.subscribeChannel = deps.subscribe ?? subscribeTables;
    this.now = deps.now ?? (() => new Date());
    this.newId = deps.newId ?? (() => crypto.randomUUID());
    this.timeoutMs = deps.timeoutMs ?? REQUEST_TIMEOUT_MS;
    const online = (deps.isOnline ?? (() => typeof navigator === "undefined" || navigator.onLine))();
    this.offline = !online;
    this.today = todayInJst(this.now());
  }

  // ---- 画面とのつなぎ ----
  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  };
  getSnapshot = (): ChoreSnapshot => (this.snapshot ??= this.build());
  onFailure(listener: (f: ChoreFailure) => void): () => void {
    this.failureListeners.add(listener);
    return () => void this.failureListeners.delete(listener);
  }
  private build(): ChoreSnapshot {
    const view: Rows = { chore: new Map(this.server.chore), chore_log: new Map(this.server.chore_log), note: new Map(this.server.note) };
    for (const op of this.ops) {
      const rows = view[op.table];
      if (op.kind === "insert") rows.set(op.id, op.row);
      else if (op.kind === "delete") rows.delete(op.id);
      else {
        const row = rows.get(op.id);
        if (row) rows.set(op.id, { ...row, ...op.patch } as AnyRow);
      }
    }
    return {
      load: this.load,
      offline: this.offline,
      today: this.today,
      data: { chores: [...view.chore.values()] as Chore[], logs: [...view.chore_log.values()] as ChoreLog[], notes: [...view.note.values()] as Note[] },
      saving: this.ops.length > 0,
    };
  }
  private emit(): void {
    this.snapshot = null;
    for (const l of [...this.listeners]) l();
  }

  // ---- 開始と終了 ----
  start(): void {
    if (this.started) return;
    this.started = true;
    this.cleanups.push(this.subscribeChannel(this.householdId, TABLES, (c) => this.applyChange(c), (s) => this.onStatus(s)));
    if (typeof window !== "undefined") {
      const online = () => this.setOnline(true);
      const offline = () => this.setOnline(false);
      const visible = () => {
        if (document.visibilityState !== "visible") return;
        this.refreshToday();
        void this.refresh();
      };
      window.addEventListener("online", online);
      window.addEventListener("offline", offline);
      document.addEventListener("visibilitychange", visible);
      this.cleanups.push(
        () => window.removeEventListener("online", online),
        () => window.removeEventListener("offline", offline),
        () => document.removeEventListener("visibilitychange", visible),
      );
    }
    const timer = setInterval(() => this.refreshToday(), TODAY_INTERVAL_MS);
    this.cleanups.push(() => clearInterval(timer));
    void this.refresh();
  }
  /** 画面を離れても、送り始めた操作は最後まで送る */
  stop(): void {
    this.started = false;
    for (const c of this.cleanups) c();
    this.cleanups = [];
  }
  reload(): void {
    if (this.load === "error") {
      this.load = "loading";
      this.emit();
    }
    void this.refresh();
  }
  private refreshToday(): void {
    const t = todayInJst(this.now());
    if (t === this.today) return;
    this.today = t;
    this.emit();
  }
  setOnline(online: boolean): void {
    if (this.offline === !online) return;
    this.offline = !online;
    if (online && this.load === "error") this.load = "loading";
    this.emit();
    if (online) void this.refresh();
  }
  private onStatus(status: ChannelStatus): void {
    // つながり直したら、切れていた間の変更を読み直す
    if (status === "subscribed") void this.refresh();
  }

  // ---- サーバーの行の取り込み ----
  private async refresh(): Promise<void> {
    if (!this.started) return;
    if (this.offline) {
      if (this.load !== "ready") {
        this.load = "error";
        this.emit();
      }
      return;
    }
    if (this.fetching) {
      this.fetchAgain = true;
      return;
    }
    this.fetching = true;
    const since = this.seq;
    const result = await this.request((signal) => this.api.fetchChoreData(this.householdId, signal));
    this.fetching = false;
    if (!this.started) return;
    if (result.ok) {
      this.applyFetched("chore", result.value.chores, since);
      this.applyFetched("chore_log", result.value.logs, since);
      this.applyFetched("note", result.value.notes, since);
      this.load = "ready";
    } else if (this.load !== "ready") {
      this.load = "error";
    }
    this.emit();
    if (this.fetchAgain) {
      this.fetchAgain = false;
      void this.refresh();
    }
  }
  private applyFetched(table: ChoreTable, rows: AnyRow[], since: number): void {
    const fresh = new Map(rows.map((r) => [r.id, r]));
    const changedMeanwhile = (id: string) => (this.touched.get(id) ?? 0) > since;
    for (const id of [...this.server[table].keys()]) if (!fresh.has(id) && !changedMeanwhile(id)) this.server[table].delete(id);
    for (const [id, row] of fresh) if (!changedMeanwhile(id)) this.server[table].set(id, row);
  }
  private putServer(table: ChoreTable, row: AnyRow): void {
    const known = this.server[table].get(row.id);
    if (known && cmpTs(row.updatedAt, known.updatedAt) < 0) return;
    this.server[table].set(row.id, row);
    this.touched.set(row.id, ++this.seq);
  }
  private dropServer(table: ChoreTable, id: string): void {
    this.server[table].delete(id);
    this.touched.set(id, ++this.seq);
    if (table !== "chore") return;
    for (const l of [...this.server.chore_log.values()] as ChoreLog[]) if (l.choreId === id) this.dropServer("chore_log", l.id);
  }
  private applyChange(raw: Raw): void {
    const table = raw?.table as ChoreTable;
    if (raw?.operation === "DELETE" && raw.old_record) this.dropServer(table, realApi.toChoreRow(table, raw.old_record).id);
    else if (raw?.record) this.putServer(table, realApi.toChoreRow(table, raw.record));
    this.emit();
  }

  // ---- 送信 ----
  private async request<T>(run: (signal: AbortSignal) => Promise<ChoreResult<T>>): Promise<ChoreResult<T>> {
    try {
      return await withTimeout(run, this.timeoutMs);
    } catch {
      return { ok: false, reason: "failed" };
    }
  }
  private enqueue(...ops: Op[]): boolean {
    if (this.offline) return false;
    for (const op of ops) {
      // まだ送っていない同じ行の変更は、1つにまとめる(先頭は送信中かもしれないので触らない)
      const last = this.ops.at(-1);
      const mergeable = op.kind === "patch" && last?.kind === "patch" && last.id === op.id && !op.needs && !last.needs && !(this.sending && this.ops.length === 1);
      if (mergeable) this.ops[this.ops.length - 1] = { ...last, label: op.label, patch: { ...last.patch, ...op.patch } };
      else this.ops.push(op);
    }
    this.emit();
    void this.flush();
    return true;
  }
  private async flush(): Promise<void> {
    if (this.sending) return;
    this.sending = true;
    while (this.ops.length > 0) {
      const op = this.ops[0];
      const result = await this.request<AnyRow | null>((signal) => this.send(op, signal));
      this.ops.shift();
      if (result.ok) {
        if (op.kind === "delete") this.dropServer(op.table, op.id);
        else if (result.value) this.putServer(op.table, result.value);
      } else {
        if (result.reason === "not_found") this.dropServer(op.table, op.id);
        // 足せなかった行・もう無い行への残りの操作は送らない(同じ失敗を何度も知らせない)
        if (result.reason === "not_found" || op.kind === "insert") {
          const dead = op.id;
          this.ops = this.ops.filter((o) => o.id !== dead && o.needs !== dead);
        }
        for (const l of this.failureListeners) l({ kind: result.reason === "not_found" ? "gone" : "save_failed", label: op.label });
        // 届いたのに返事だけ失敗したかもしれないので、読み直して合わせる
        void this.refresh();
      }
      this.emit();
    }
    this.sending = false;
  }
  private send(op: Op, signal: AbortSignal): Promise<ChoreResult<AnyRow | null>> {
    if (op.kind === "insert") return this.api.insertChoreRow(op.table, op.row, signal);
    if (op.kind === "patch") return this.api.updateChoreRow(op.table, op.id, op.patch, signal);
    return this.api.deleteChoreRow(op.table, op.id, signal);
  }

  // ---- 操作。電波が無いときは何もせず false ----
  private base() {
    const at = this.now().toISOString();
    return { id: this.newId(), householdId: this.householdId, createdAt: at, updatedAt: at };
  }
  private choreName(id: string): string {
    return this.getSnapshot().data.chores.find((c) => c.id === id)?.name ?? "やること";
  }
  private noteTitle(id: string): string {
    return this.getSnapshot().data.notes.find((n) => n.id === id)?.title ?? "覚書";
  }

  addChore(input: { name: string; dueOn: string | null; interval: Interval | null }): boolean {
    const row: Chore = { ...this.base(), ...input, name: input.name.trim() };
    return this.enqueue({ kind: "insert", table: "chore", id: row.id, label: row.name, row });
  }
  updateChore(id: string, patch: ChorePatches["chore"]): boolean {
    return this.enqueue({ kind: "patch", table: "chore", id, label: this.choreName(id), patch });
  }
  deleteChore(id: string): boolean {
    return this.enqueue({ kind: "delete", table: "chore", id, label: this.choreName(id) });
  }
  /** 「やった」: 記録を足し、次の期限にする(CH-F02) */
  recordDone(choreId: string, doneOn: string, nextDueOn: string | null): boolean {
    const label = this.choreName(choreId);
    const row: ChoreLog = { ...this.base(), choreId, doneOn };
    return this.enqueue(
      { kind: "insert", table: "chore_log", id: row.id, label, row, needs: choreId },
      { needs: row.id, kind: "patch", table: "chore", id: choreId, label, patch: { dueOn: nextDueOn } },
    );
  }
  updateLog(log: ChoreLog, doneOn: string): boolean {
    return this.enqueue({ kind: "patch", table: "chore_log", id: log.id, label: this.choreName(log.choreId), patch: { doneOn } });
  }
  deleteLog(log: ChoreLog): boolean {
    return this.enqueue({ kind: "delete", table: "chore_log", id: log.id, label: this.choreName(log.choreId) });
  }
  addNote(input: { title: string; body: string }): boolean {
    const row: Note = { ...this.base(), title: input.title.trim(), body: input.body, archivedAt: null };
    return this.enqueue({ kind: "insert", table: "note", id: row.id, label: row.title, row });
  }
  updateNote(id: string, patch: Pick<ChorePatches["note"], "title" | "body">): boolean {
    return this.enqueue({ kind: "patch", table: "note", id, label: this.noteTitle(id), patch });
  }
  setNoteArchived(id: string, archived: boolean): boolean {
    return this.enqueue({ kind: "patch", table: "note", id, label: this.noteTitle(id), patch: { archivedAt: archived ? this.now().toISOString() : null } });
  }
  deleteNote(id: string): boolean {
    return this.enqueue({ kind: "delete", table: "note", id, label: this.noteTitle(id) });
  }
}
