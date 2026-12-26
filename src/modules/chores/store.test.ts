import { afterEach, describe, expect, it, vi } from "vitest";
import type { ChannelStatus } from "@/lib/supabase/realtime";
import { ChoreStore, type ChoreApi, type ChoreFailure } from "./store";
import type { Chore, ChoreData, ChoreLog, ChoreTables, Note } from "./types";

type Row = Chore | ChoreLog | Note;
const ts = (n: number) => `2026-12-26T00:00:00.${String(n).padStart(6, "0")}+00:00`;
const chore = (id: string, name = id, n = 1): Chore => ({ id, householdId: "h", createdAt: ts(1), updatedAt: ts(n), name, dueOn: null, interval: null });
const raw = (c: Chore) => ({ id: c.id, household_id: "h", created_at: c.createdAt, updated_at: c.updatedAt, name: c.name, due_on: c.dueOn, interval_count: null, interval_unit: null });

/** 手で応答を返すサーバー。gate を閉じている間、書き込みは返事を待つ */
function setup(initial: Partial<ChoreData> = {}) {
  let clock = 100;
  const rows = new Map<string, Row>([...(initial.chores ?? []), ...(initial.logs ?? []), ...(initial.notes ?? [])].map((r) => [r.id, r]));
  const calls: string[] = [];
  let fail: string | null = null;
  let gate: Promise<void> = Promise.resolve();
  const step = async (name: string) => {
    calls.push(name);
    await gate;
    return fail !== null && name.startsWith(fail);
  };
  const list = <T,>(test: (r: Row) => boolean) => [...rows.values()].filter(test) as T[];
  const api: ChoreApi = {
    fetchChoreData: vi.fn(async () => ({
      ok: true as const,
      value: { chores: list<Chore>((r) => "name" in r), logs: list<ChoreLog>((r) => "doneOn" in r), notes: list<Note>((r) => "title" in r) },
    })),
    async insertChoreRow(table, row) {
      if (await step(`insert ${table}`)) return { ok: false, reason: "failed" };
      const saved = { ...row, updatedAt: ts(++clock) };
      rows.set(row.id, saved);
      return { ok: true, value: saved };
    },
    async updateChoreRow<T extends keyof ChoreTables>(table: T, id: string, patch: object) {
      if (await step(`update ${table} ${JSON.stringify(patch)}`)) return { ok: false as const, reason: "failed" as const };
      const row = rows.get(id);
      if (!row) return { ok: false as const, reason: "not_found" as const };
      const saved = { ...row, ...patch, updatedAt: ts(++clock) };
      rows.set(id, saved);
      return { ok: true as const, value: saved as ChoreTables[T] };
    },
    async deleteChoreRow(table, id) {
      if (await step(`delete ${table}`)) return { ok: false, reason: "failed" };
      rows.delete(id);
      return { ok: true, value: null };
    },
  };
  let onChange: (r: { table?: string; operation?: string; record?: unknown; old_record?: unknown }) => void = () => {};
  let onStatus: (s: ChannelStatus) => void = () => {};
  let n = 0;
  const store = new ChoreStore("h", {
    api,
    subscribe: (_h, _t, change, status) => {
      onChange = change;
      onStatus = status;
      return () => {};
    },
    now: () => new Date("2026-12-26T12:00:00+09:00"),
    newId: () => `new${++n}`,
    isOnline: () => true,
  });
  const failures: ChoreFailure[] = [];
  store.onFailure((f) => failures.push(f));
  return {
    store, api, rows, calls, failures,
    setFail: (f: string | null) => void (fail = f),
    hold: () => {
      let open = () => {};
      gate = new Promise((r) => (open = r));
      return open;
    },
    change: (r: Parameters<typeof onChange>[0]) => onChange(r),
    status: (s: ChannelStatus) => onStatus(s),
  };
}
const settle = () => new Promise((r) => setTimeout(r, 0));
const data = (s: ChoreStore) => s.getSnapshot().data;
const stores: ChoreStore[] = [];
async function started(initial?: Partial<ChoreData>) {
  const t = setup(initial);
  stores.push(t.store);
  t.store.start();
  await settle();
  return t;
}
afterEach(() => stores.splice(0).forEach((s) => s.stop()));

describe("ChoreStore", () => {
  it("読み込みが終わると ready。日本時間の今日を持つ", async () => {
    const t = await started({ chores: [chore("a")] });
    expect(t.store.getSnapshot()).toMatchObject({ load: "ready", today: "2026-12-26", saving: false });
    expect(data(t.store).chores).toHaveLength(1);
  });

  it("保存を待たずに画面が変わり、送り終えたらサーバーの行になる", async () => {
    const t = await started();
    const open = t.hold();
    t.store.addChore({ name: " 布団干し ", dueOn: null, interval: null });
    expect(data(t.store).chores[0].name).toBe("布団干し");
    expect(t.store.getSnapshot().saving).toBe(true);
    open();
    await settle();
    expect(t.store.getSnapshot().saving).toBe(false);
    expect(t.rows.has("new1")).toBe(true);
  });

  it("「やった」は記録を足してから期限を変える", async () => {
    const t = await started({ chores: [chore("a")] });
    t.store.recordDone("a", "2026-12-26", "2027-03-26");
    expect(data(t.store).logs[0]).toMatchObject({ choreId: "a", doneOn: "2026-12-26" });
    expect(data(t.store).chores[0].dueOn).toBe("2027-03-26");
    await settle();
    expect(t.calls).toEqual(["insert chore_log", 'update chore {"dueOn":"2027-03-26"}']);
  });

  it("記録を足せなかったら、期限も変えずに元に戻し、知らせは1回だけ", async () => {
    const t = await started({ chores: [chore("a")] });
    t.setFail("insert");
    t.store.recordDone("a", "2026-12-26", "2027-03-26");
    await settle();
    expect(data(t.store)).toMatchObject({ logs: [], chores: [{ dueOn: null }] });
    expect(t.calls).toEqual(["insert chore_log"]);
    expect(t.failures).toEqual([{ kind: "save_failed", label: "a" }]);
  });

  it("足せなかったやることへの、続きの操作は送らない", async () => {
    const t = await started();
    t.setFail("insert");
    const open = t.hold();
    t.store.addChore({ name: "x", dueOn: null, interval: null });
    t.store.recordDone("new1", "2026-12-26", null);
    open();
    await settle();
    expect(t.calls).toEqual(["insert chore"]);
    expect(data(t.store)).toMatchObject({ chores: [], logs: [] });
    expect(t.failures).toHaveLength(1);
    expect(t.store.getSnapshot().saving).toBe(false);
  });

  it("相手が先に消していたら、行を消して gone を知らせる", async () => {
    const t = await started({ chores: [chore("a")] });
    t.rows.delete("a");
    t.store.updateChore("a", { name: "b" });
    await settle();
    expect(data(t.store).chores).toEqual([]);
    expect(t.failures[0].kind).toBe("gone");
  });

  it("送信中でない同じ行の変更は、1つにまとめて送る", async () => {
    const t = await started({ chores: [chore("a")] });
    const open = t.hold();
    t.store.updateChore("a", { name: "1" });
    t.store.updateChore("a", { name: "2" });
    t.store.updateChore("a", { dueOn: "2027-01-01" });
    expect(data(t.store).chores[0]).toMatchObject({ name: "2", dueOn: "2027-01-01" });
    open();
    await settle();
    expect(t.calls).toEqual(['update chore {"name":"1"}', 'update chore {"name":"2","dueOn":"2027-01-01"}']);
  });

  it("やることを消すと、記録も画面から消える", async () => {
    const t = await started({ chores: [chore("a")], logs: [{ id: "l", householdId: "h", createdAt: ts(1), updatedAt: ts(1), choreId: "a", doneOn: "2026-12-01" }] });
    t.store.deleteChore("a");
    await settle();
    expect(data(t.store)).toMatchObject({ chores: [], logs: [] });
  });

  it("相手の変更の知らせを取り込む。古い知らせでは戻さない", async () => {
    const t = await started({ chores: [chore("a", "今", 50)] });
    t.change({ table: "chore", operation: "UPDATE", record: raw(chore("a", "古い", 10)) });
    expect(data(t.store).chores[0].name).toBe("今");
    t.change({ table: "chore", operation: "UPDATE", record: raw(chore("a", "新しい", 60)) });
    expect(data(t.store).chores[0].name).toBe("新しい");
    t.change({ table: "chore", operation: "DELETE", old_record: raw(chore("a")) });
    expect(data(t.store).chores).toEqual([]);
  });

  it("読み込みの間に届いた変更を、古い読み込みの結果で消さない", async () => {
    const t = setup();
    stores.push(t.store);
    let answer = (): void => {};
    vi.mocked(t.api.fetchChoreData).mockImplementationOnce(() => new Promise((r) => (answer = () => r({ ok: true, value: { chores: [], logs: [], notes: [] } }))));
    t.store.start();
    t.change({ table: "chore", operation: "INSERT", record: raw(chore("late")) });
    answer();
    await settle();
    expect(data(t.store).chores.map((c) => c.id)).toEqual(["late"]);
  });

  it("電波が無いときは変えられない。戻ると読み直す", async () => {
    const t = await started({ chores: [chore("a")] });
    t.store.setOnline(false);
    expect(t.store.updateChore("a", { name: "b" })).toBe(false);
    expect(t.calls).toEqual([]);
    t.rows.set("b", chore("b"));
    t.store.setOnline(true);
    await settle();
    expect(data(t.store).chores).toHaveLength(2);
  });

  it("覚書をアーカイブし、戻せる", async () => {
    const t = await started();
    t.store.addNote({ title: "防災", body: "水" });
    t.store.setNoteArchived("new1", true);
    expect(data(t.store).notes[0].archivedAt).not.toBeNull();
    t.store.setNoteArchived("new1", false);
    await settle();
    expect(data(t.store).notes[0].archivedAt).toBeNull();
  });
});
