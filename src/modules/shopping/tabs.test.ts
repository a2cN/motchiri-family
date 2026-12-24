import { afterEach, describe, expect, it, vi } from "vitest";
import type { StockFailure } from "@/lib/supabase/stock";
import { FakeShoppingServer, H1 } from "./fake-server";
import { MemoryShoppingLocal } from "./memory-local";
import { ShoppingStore, type ShoppingFailureNotice } from "./store";
import type { ItemName, ShoppingListEntry } from "./types";

// 買い物リストのタブ・個数・並べ替え・まとめて消す・いつものの追加(stock-lists)
const flush = async () => {
  for (let i = 0; i < 12; i++) await new Promise((r) => setTimeout(r, 0));
};
const live: ShoppingStore[] = [];
afterEach(() => {
  live.splice(0).forEach((s) => s.stop());
  vi.useRealTimers();
});
async function setup(opts: { rows?: Array<[string, Partial<ShoppingListEntry>]>; local?: MemoryShoppingLocal; server?: FakeShoppingServer; fail?: StockFailure[]; online?: boolean } = {}) {
  const server = opts.server ?? new FakeShoppingServer();
  for (const [id, over] of opts.rows ?? []) server.add(id, over);
  const local = opts.local ?? new MemoryShoppingLocal();
  let n = 0;
  const store = new ShoppingStore(H1, {
    api: server, local, subscribe: () => () => {}, now: () => new Date("2026-11-14T03:00:00Z"), newId: () => `n${++n}`, timeoutMs: 1000, isOnline: () => opts.online ?? true,
  });
  live.push(store);
  const notices: ShoppingFailureNotice[] = [];
  store.onFailure((x) => notices.push(x));
  store.start();
  await flush();
  const snap = () => store.getSnapshot();
  return { server, local, store, notices, snap, names: () => snap().entries.map((e) => e.name), tabs: () => snap().tabs.map((t) => t.name) };
}
const milk: ItemName = { id: "i1", name: "牛乳", itemKind: "food", autoSource: "regular" };
const soy: ItemName = { id: "i2", name: "しょうゆ", itemKind: "food", autoSource: "low" };
const paper: ItemName = { id: "i3", name: "紙", itemKind: "supply", autoSource: "out" };
const egg: ItemName = { id: "i4", name: "卵", itemKind: "food", autoSource: null };

describe("タブ", () => {
  it("最初は「買い物リスト」が1つ。足すと開き、品物とメモはタブごとに分かれる", async () => {
    const h = await setup({ rows: [["卵", {}]] });
    expect(h.tabs()).toEqual(["買い物リスト"]);
    expect(h.store.addTab(" 明日 ")).toEqual({ ok: true });
    expect(h.tabs()).toEqual(["買い物リスト", "明日"]);
    expect(h.snap().activeTabId).toBe("n1");
    expect(h.names()).toEqual([]);
    h.store.addManual("卵"); // 別のタブになら、同じ名前でも足せる
    h.store.setMemo("明日のメモ");
    expect(h.names()).toEqual(["卵"]);
    h.store.selectTab(H1);
    expect(h.snap().memo).toBe("");
    await new Promise((r) => setTimeout(r, 700));
    await flush();
    expect(h.server.tabs.get("n1")).toMatchObject({ name: "明日", memo: "明日のメモ" });
    expect(h.server.rows.get("n2")).toMatchObject({ tabId: "n1", name: "卵" });
    expect(h.snap().pendingCount).toBe(0);
  });
  it("名前は空白だけ・21文字は不可。10個を超えて作れない", async () => {
    const h = await setup();
    expect(h.store.addTab("  ")).toEqual({ ok: false, reason: "empty" });
    expect(h.store.addTab("あ".repeat(21))).toEqual({ ok: false, reason: "empty" });
    for (let i = 2; i <= 10; i++) expect(h.store.addTab(`${i}`)).toEqual({ ok: true });
    expect(h.store.addTab("11")).toEqual({ ok: false, reason: "limit" });
    expect(h.tabs()).toHaveLength(10);
  });
  it("名前を変える。消すと左隣が開き、元に戻すと品物ごと戻って、そのタブが開く", async () => {
    const h = await setup({ rows: [["卵", {}]] });
    h.store.addTab("明日");
    h.store.addManual("豆腐");
    h.store.renameTab("n1", "日曜");
    const undo = h.store.removeTab("n1");
    expect(undo?.label).toBe("「日曜」を消しました");
    expect(h.tabs()).toEqual(["買い物リスト"]);
    expect(h.names()).toEqual(["卵"]);
    await flush();
    expect(h.server.tabs.get("n1")?.deletedAt).not.toBeNull();
    undo?.undo();
    expect(h.snap().activeTabId).toBe("n1");
    expect(h.names()).toEqual(["豆腐"]);
    await flush();
    expect(h.server.tabs.get("n1")).toMatchObject({ name: "日曜", deletedAt: null });
  });
  it("最後の1つを消すと、空の「買い物リスト」が残る。元に戻すと、その空のタブは消える", async () => {
    const h = await setup({ rows: [["卵", {}]] });
    h.store.renameTab(H1, "今日");
    const undo = h.store.removeTab(H1);
    expect(h.tabs()).toEqual(["買い物リスト"]);
    expect(h.names()).toEqual([]);
    await flush();
    // サーバーでも、生きているタブが無くなる瞬間が無い(足す → 消す の順)
    const calls = h.server.calls.filter((c) => /Tab:/.test(c));
    expect(calls.findIndex((c) => c.startsWith("insertTab:"))).toBeLessThan(calls.findIndex((c) => c.includes('"deleted":true')));
    undo?.undo();
    await flush();
    expect(h.tabs()).toEqual(["今日"]);
    expect(h.names()).toEqual(["卵"]);
    expect([...h.server.tabs.values()].filter((t) => t.deletedAt === null).map((t) => t.name)).toEqual(["今日"]);
  });
  it("名前の変更を送る前に最後の1つを消しても、足す → 消す の順のまま(まとめて前に寄せない)", async () => {
    const h = await setup();
    h.store.setOnline(false);
    h.store.renameTab(H1, "今日");
    h.store.removeTab(H1);
    h.store.setOnline(true);
    await flush();
    expect(h.server.calls.filter((c) => /Tab:/.test(c)).map((c) => c.split(":")[0])).toEqual(["patchTab", "insertTab", "patchTab"]);
  });
  it("元に戻す前に、残った空のタブへ書いていたら、そのタブは消さない", async () => {
    const h = await setup();
    const undo = h.store.removeTab(H1);
    h.store.addManual("豆腐");
    undo?.undo();
    expect(h.tabs()).toHaveLength(2);
  });
  it("開いていたタブは端末に覚える。相手がそのタブを消したら、先頭のタブが開く", async () => {
    const local = new MemoryShoppingLocal();
    const h = await setup({ local });
    h.store.addTab("明日");
    await flush();
    h.store.stop();
    const again = await setup({ local, server: h.server });
    expect(again.snap().activeTabId).toBe("n1");
    const t = h.server.tabs.get("n1")!;
    h.server.tabs.set("n1", { ...t, deletedAt: h.server.stamp(), updatedAt: h.server.stamp() });
    await again.store.syncNow();
    expect(again.snap().activeTabId).toBe(H1);
  });
  it("タブを足すのが拒まれたら、そのタブの品物・メモも取り下げ、通知は1回", async () => {
    const h = await setup();
    h.store.setOnline(false);
    h.store.addTab("明日");
    h.store.addManual("豆腐");
    h.store.toggle("n2");
    h.store.setMemo("め");
    h.server.failures.push("forbidden");
    h.store.setOnline(true);
    await flush();
    expect(h.notices).toEqual([{ kind: "save_failed", itemName: "明日" }]);
    expect(h.snap().pendingCount).toBe(0);
    expect(h.tabs()).toEqual(["買い物リスト"]);
  });
});

describe("いつもの・減ったものを追加", () => {
  it("足すものは、開いているタブにまだ無いものだけ。切れた・減った・いつもの の順で一番下に入る", async () => {
    const h = await setup({ rows: [["卵", {}], ["しょうゆ", {}]] });
    h.store.setCandidates([milk, soy, paper, egg]);
    expect(h.snap().autoCount).toBe(2); // しょうゆは同じ名前の手入力がある
    const r = h.store.addAuto();
    expect(r?.label).toBe("2件を追加しました");
    expect(h.names()).toEqual(["卵", "しょうゆ", "紙", "牛乳"]);
    expect(h.snap().entries.slice(2).map((e) => [e.itemId, e.source])).toEqual([["i3", "out"], ["i1", "regular"]]);
    expect(h.snap().autoCount).toBe(0);
    expect(h.store.addAuto()).toBeNull();
    await flush();
    expect(h.server.rows.get("n1")).toMatchObject({ itemId: "i3", source: "out", tabId: H1 });
    r?.undo();
    expect(h.names()).toEqual(["卵", "しょうゆ"]);
  });
  it("2台が電波の無い所で同じ品物を足していたら、後から届いた方は黙って引っ込み、行は1つ", async () => {
    const h = await setup();
    h.store.setCandidates([milk]);
    h.store.setOnline(false);
    h.store.addAuto();
    h.store.toggle("n1");
    h.server.add("other", { itemId: "i1", name: "牛乳", source: "regular" });
    h.store.setOnline(true);
    await flush();
    expect(h.names()).toEqual(["牛乳"]);
    expect(h.snap().entries[0].id).toBe("other");
    expect(h.notices).toEqual([]);
    expect(h.snap().pendingCount).toBe(0);
  });
});

describe("個数・並べ替え・消す", () => {
  it("個数は 1〜99。再読み込みしても残る", async () => {
    const h = await setup({ rows: [["卵", {}]] });
    expect(h.snap().entries[0].quantity).toBe(1);
    h.store.setQuantity("卵", 3);
    await flush();
    expect(h.server.rows.get("卵")?.quantity).toBe(3);
    h.store.setQuantity("卵", 0);
    expect(h.snap().entries[0].quantity).toBe(1);
    h.store.setQuantity("卵", 100);
    expect(h.snap().entries[0].quantity).toBe(99);
  });
  it("並べ替えは、動かした行だけを送る。新しい品物は一番下", async () => {
    const h = await setup({ rows: [["a", {}], ["b", {}], ["c", {}]] });
    h.store.move("c", 0);
    expect(h.names()).toEqual(["c", "a", "b"]);
    h.store.move("c", 1);
    expect(h.names()).toEqual(["a", "c", "b"]);
    h.store.addManual("d");
    expect(h.names()).toEqual(["a", "c", "b", "d"]);
    await flush();
    expect(h.names()).toEqual(["a", "c", "b", "d"]);
    expect(h.server.calls.filter((c) => c.startsWith("patchEntry")).every((c) => c.startsWith("patchEntry:c:"))).toBe(true);
  });
  it("消す → 元に戻すで、同じ場所に戻る", async () => {
    const h = await setup({ rows: [["a", {}], ["b", { itemId: "i1", source: "regular" }], ["c", {}]] });
    const undo = h.store.remove("b");
    expect(undo?.label).toBe("bを消しました");
    expect(h.names()).toEqual(["a", "c"]);
    await flush();
    expect(h.server.rows.get("b")?.deletedAt).not.toBeNull();
    undo?.undo();
    undo?.undo(); // 2回押しても1回
    expect(h.names()).toEqual(["a", "b", "c"]);
    await flush();
    expect(h.server.rows.get("b")?.deletedAt).toBeNull();
  });
  it("買ったものを消す: チェックした行だけ。ほかのタブには触れない。元に戻すとチェックごと戻る", async () => {
    const h = await setup({ rows: [["a", { isChecked: true }], ["b", {}], ["c", { isChecked: true }], ["x", { isChecked: true, tabId: "t2" }]] });
    const r = h.store.removeChecked();
    expect(r?.label).toBe("買ったもの2件を消しました");
    expect(h.names()).toEqual(["b"]);
    await flush();
    expect(h.server.rows.get("x")?.deletedAt).toBeNull();
    r?.undo();
    expect(h.snap().entries.map((e) => [e.name, e.isChecked])).toEqual([["a", true], ["b", false], ["c", true]]);
    expect((await setup({ rows: [["b", {}]] })).store.removeChecked()).toBeNull();
  });
});

describe("拒まれたメモの文を残す(OD-stock-feedback-13)", () => {
  it("サーバーの値に戻さず、打った文が残る。次に打って送れたら、ふつうに戻る", async () => {
    const h = await setup();
    h.server.failures.push("forbidden");
    h.store.setMemo("大事な文");
    await new Promise((r) => setTimeout(r, 700));
    await flush();
    expect(h.notices).toEqual([{ kind: "save_failed", itemName: "買い物メモ" }]);
    expect(h.snap()).toMatchObject({ memo: "大事な文", memoSave: "idle", pendingCount: 0 });
    await h.store.syncNow();
    expect(h.snap().memo).toBe("大事な文");
    h.store.setMemo("大事な文。");
    await new Promise((r) => setTimeout(r, 700));
    await flush();
    expect(h.server.tabs.get(H1)?.memo).toBe("大事な文。");
    expect(h.snap()).toMatchObject({ memo: "大事な文。", memoSave: "sent" });
  });
});
