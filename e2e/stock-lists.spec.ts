import { expect, test, type Locator, type Page, type TestInfo } from "@playwright/test";
import { findBottomOverlap, findHorizontalOverflow, findSmallInputs, findSmallTapTargets } from "./checks";
import { sql } from "./db";
import { addManual, checkbox, chooseMenu, contextOptions, dbEntries, dbEntry, dbMemo, dragTo, goOffline, goOnline, memoBox, openRow, removeRow, rowNames, rowOf, swipe, tabChip, trackWrites, wait, writeMemo } from "./shopping-helpers";
import { openShoppingList, resetMasters, resetShopping, seedShopping, seedStock, seedSupplies, shotPath, stockHousehold, stockWho } from "./stock-helpers";

// 買い物リストのタブ・スワイプで消す・並べ替え・個数・まとめて消す(docs/design/stock-lists/)。
// 指の動きはマウスで代わりをする(WebKit のエミュレーションに、指のスワイプと縦のスクロールの取り合いは無い。実機は人間の事後確認)。
// 世帯は T-<project>。ファイルの中は順に流す。
test.describe.configure({ mode: "default" });
const SUITE = "lists" as const;
const isPhone = (i: TestInfo) => i.project.name === "iphone-portrait";
const TAB_LIST = (page: Page) => page.getByRole("group", { name: "買い物リストを選ぶ" }).getByRole("button");
const tabNames = async (page: Page) => (await TAB_LIST(page).allTextContents()).map((t) => t.replace(/^✓/, "").trim());
const undo = (page: Page) => page.getByRole("button", { name: "元に戻す" }).click();
const dbTabs = (h: string) => sql(`select id, name, memo from public.shopping_tab where household_id = '${h}' and deleted_at is null order by (id = household_id) desc, created_at, id`) as { id: string; name: string; memo: string }[];

test.beforeEach(async ({}, info) => {
  const h = stockHousehold(info, SUITE);
  resetMasters(h);
  resetShopping(h);
  seedStock(h);
  // 並び・消す・二度押しは、1つのまとまりの中で確かめる(ジャンルごとの分けは stock-route.spec.ts)
  sql(`update public.item set genre_id = (select id from public.genre where household_id = '${h}' and name = 'その他') where household_id = '${h}' and item_kind = 'food'`);
});

async function newTab(page: Page, name: string) {
  await page.getByRole("button", { name: "リストを足す" }).click();
  await page.getByLabel("新しいリストの名前").fill(name);
  await page.getByRole("button", { name: "作る" }).click();
  await expect(tabChip(page, name)).toHaveAttribute("aria-pressed", "true");
}
test("タブ: 足す・切り替える・名前を変える・消す・元に戻す。品物とメモはタブごと。再読み込みしても、開いていたタブが開く", async ({ page }, info) => {
  test.setTimeout(90_000);
  const h = stockHousehold(info, SUITE);
  const settled = trackWrites(page);
  await openShoppingList(page, info, 1, SUITE);
  await expect.poll(() => tabNames(page)).toEqual(["買い物リスト"]);
  await addManual(page, "豆乳");
  await newTab(page, "週末");
  await expect(page.getByText("「週末」は空です")).toBeVisible();
  await addManual(page, "豆乳"); // 別のタブなら、同じ名前を足せる
  await addManual(page, "のり");
  await writeMemo(page, info, "週末のメモ");
  await tabChip(page, "買い物リスト").click();
  await expect.poll(() => rowNames(page)).toEqual(["豆乳"]);
  await tabChip(page, "週末").click();
  await expect.poll(() => rowNames(page)).toEqual(["豆乳", "のり"]);
  await chooseMenu(page, "リストの名前を変える");
  const field = page.getByLabel("リストの名前", { exact: true });
  await expect(field).toHaveValue("週末");
  await expect(field).toBeFocused();
  await field.fill("日曜のコストコ");
  await page.getByRole("button", { name: "変える" }).click();
  await expect.poll(() => tabNames(page)).toEqual(["買い物リスト", "日曜のコストコ"]);
  await settled();
  expect(dbTabs(h)).toMatchObject([{ name: "買い物リスト", memo: "" }, { name: "日曜のコストコ", memo: "週末のメモ" }]);
  await page.reload();
  await expect(tabChip(page, "日曜のコストコ")).toHaveAttribute("aria-pressed", "true");
  await expect.poll(() => rowNames(page)).toEqual(["豆乳", "のり"]);
  if (isPhone(info)) {
    await page.getByRole("link", { name: /買い物メモ/ }).click();
    await expect(page.locator("h1")).toHaveText("買い物メモ");
    await expect(page.getByText("日曜のコストコ")).toBeVisible();
    await expect(memoBox(page)).toHaveValue("週末のメモ");
    await page.getByRole("link", { name: /もどる/ }).click();
  }
  // 消す → 元に戻す(行もメモも戻る)→ もう一度消す
  await chooseMenu(page, "リストを消す");
  await expect.poll(() => tabNames(page)).toEqual(["買い物リスト"]);
  await undo(page);
  await expect.poll(() => tabNames(page)).toEqual(["買い物リスト", "日曜のコストコ"]);
  await expect.poll(() => rowNames(page)).toEqual(["豆乳", "のり"]);
  await chooseMenu(page, "リストを消す");
  await settled();
  expect(dbTabs(h).map((t) => t.name)).toEqual(["買い物リスト"]);
});

test("タブ: 10個で止まる。名前が空なら作らず、理由が出る", async ({ page }, info) => {
  await openShoppingList(page, info, 1, SUITE);
  await page.getByRole("button", { name: "リストを足す" }).click();
  await page.getByRole("button", { name: "作る" }).click();
  await expect(page.getByText("名前を入れてください")).toBeVisible(); // 空のまま: 作られず、欄が残る
  await expect(page.getByLabel("新しいリストの名前")).toBeFocused();
  await page.getByLabel("新しいリストの名前").fill("あ");
  await expect(page.getByText("名前を入れてください")).toHaveCount(0);
  await expect(TAB_LIST(page)).toHaveCount(1);
  await page.getByRole("button", { name: "やめる" }).click();
  for (let i = 2; i <= 10; i++) await newTab(page, `リスト${i}`);
  await page.getByRole("button", { name: "リストを足す" }).click();
  await expect(page.getByText("リストは10個までです")).toBeVisible();
  await expect(TAB_LIST(page)).toHaveCount(10);
});

test("スワイプ: 半分を超えて離すと消えて元に戻せる。途中で離す・縦に動かす・左から右へ動かすでは消えず、チェックも付かない", async ({ page }, info) => {
  const h = stockHousehold(info, SUITE);
  seedShopping(h, ["しょうゆ", "卵", "牛乳"]);
  const settled = trackWrites(page);
  await openShoppingList(page, info, 1, SUITE);
  await expect(rowOf(page, "卵")).toBeVisible();
  // 途中
  await swipe(page, "卵", 0.3, false);
  await expect(rowOf(page, "卵").getByText("消す", { exact: true })).toBeVisible();
  await page.mouse.up();
  await expect(page.locator("[data-swipe-under]")).toHaveCount(0);
  // 縦・左から右
  await swipe(page, "卵", 0.02, true, 60);
  await swipe(page, "卵", -0.6);
  await page.waitForTimeout(400);
  expect(await rowNames(page)).toEqual(["しょうゆ", "卵", "牛乳"]);
  for (const n of ["しょうゆ", "卵", "牛乳"]) await expect(checkbox(page, n)).not.toBeChecked();
  // 半分を超える
  await swipe(page, "卵", 0.6, false);
  await expect(rowOf(page, "卵").getByText("離すと消えます")).toBeVisible();
  await page.mouse.up();
  await expect(page.getByText("卵を消しました")).toBeVisible();
  await expect(rowOf(page, "卵")).toHaveCount(0);
  await undo(page);
  await expect.poll(() => rowNames(page)).toEqual(["しょうゆ", "卵", "牛乳"]);
  await page.waitForTimeout(400);
  await swipe(page, "卵", 0.6);
  await settled();
  expect(dbEntries(h).map((e) => e.name)).toEqual(["しょうゆ", "牛乳"]);
});

test("二度押しの穴: 行を消して詰まった直後の押しは、次の行に効かない(チェックも削除も)。少し待てば効く", async ({ page }, info) => {
  const h = stockHousehold(info, SUITE);
  seedShopping(h, ["しょうゆ", "卵", "牛乳"]);
  await openShoppingList(page, info, 1, SUITE);
  await expect(rowOf(page, "卵")).toBeVisible();
  // 消した瞬間に、詰まってきた行(卵)を押す。間に通信や描画の待ちを挟まないよう、ページの中で続けて行う
  await rowOf(page, "しょうゆ").getByRole("button", { name: "しょうゆの個数" }).click();
  await page.evaluate(async () => {
    document.querySelector<HTMLElement>('[aria-label="しょうゆを消す"]')!.click();
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    const next = document.querySelector<HTMLElement>("li[data-entry]")!;
    next.querySelector<HTMLElement>('[role="checkbox"]')!.click();
    next.querySelector<HTMLElement>('[aria-label^="卵の個数"]')!.click();
  });
  await expect(rowOf(page, "しょうゆ")).toHaveCount(0);
  await page.waitForTimeout(400);
  await expect(checkbox(page, "卵")).not.toBeChecked();
  await expect(page.getByRole("button", { name: "卵を消す" })).toHaveCount(0);
  await checkbox(page, "卵").click();
  await expect(checkbox(page, "卵")).toBeChecked();
});

/** 画面の同じ所を、gap ミリ秒おいて2回押す */
async function tapTwice(page: Page, target: Locator, gap: number) {
  const b = (await target.boundingBox())!;
  const [x, y] = [b.x + b.width / 2, b.y + b.height / 2];
  await page.mouse.click(x, y);
  if (gap > 0) await page.waitForTimeout(gap);
  await page.mouse.click(x, y);
}

test("二度押しの穴: 「いつもの・減ったものを追加」の2回目は、載った品物にも「まとめて消す」にも効かない。残量も変わらない", async ({ page }, info) => {
  test.setTimeout(90_000);
  const h = stockHousehold(info, SUITE);
  seedSupplies(h);
  const levels = () => sql(`select name, stock_level from public.item where household_id = '${h}' and tracking = 'level' order by name`);
  const before = levels();
  const pull = page.getByRole("button", { name: /^いつもの・減ったものを追加/ });
  await openShoppingList(page, info, 1, SUITE);
  const settled = trackWrites(page);
  for (const gap of [0, 150, 400]) {
    await pull.waitFor();
    await tapTwice(page, pull, gap);
    await expect(pull).toHaveCount(0);
    await page.waitForTimeout(700);
    await expect(page.locator('li[data-entry] [aria-checked="true"]')).toHaveCount(0);
    await undo(page);
    await expect(page.locator("li[data-entry]")).toHaveCount(0);
  }
  // 1件だけ載ると、ボタンのあった所に「まとめて消す」が来ることがある
  await pull.click();
  await page.waitForTimeout(700);
  const names = await rowNames(page);
  await removeRow(page, names.at(-1)!);
  await page.waitForTimeout(400);
  await checkbox(page, names[0]).click();
  await expect(page.getByText(/を消しました$/)).toHaveCount(0, { timeout: 10_000 }); // 通知がボタンに重なっている間は押せない
  await pull.evaluate((el) => el.scrollIntoView({ block: "center" }));
  await tapTwice(page, pull, 150);
  await page.waitForTimeout(700);
  await expect.poll(async () => (await rowNames(page)).toSorted()).toEqual(names.toSorted()); // チェックした行は一番下
  await checkbox(page, names[1]).click(); // 少し待てば効く
  await expect(checkbox(page, names[1])).toBeChecked();
  await page.waitForTimeout(400);
  await checkbox(page, names[1]).click();
  await page.waitForTimeout(400);
  await checkbox(page, names[0]).click();
  await settled();
  expect(levels().filter((x) => x.name !== names[0] && x.name !== names[1])).toEqual(before.filter((x) => x.name !== names[0] && x.name !== names[1]));
});

/**
 * 名前のカードの守り(350ms)の内に、2回押せた回だけを確かめに使う。混んで2回目が遅れた回は、reset して押し直す。
 * 画面と同じく、click の timeStamp の間隔で測る。
 */
async function tapTwiceWithin(page: Page, gap: number, reset: () => Promise<void>, open: () => Promise<Locator>) {
  for (let attempt = 1; ; attempt++) {
    const target = await open();
    await page.evaluate(() => {
      const w = window as unknown as { clickTimes?: number[] };
      if (!w.clickTimes) window.addEventListener("click", (e) => w.clickTimes!.push(e.timeStamp), true);
      w.clickTimes = [];
    });
    await tapTwice(page, target, gap);
    const ms = await page.evaluate(() => {
      const t = (window as unknown as { clickTimes: number[] }).clickTimes;
      return t[1] - t[0];
    });
    if (ms < 350) return;
    expect(attempt, `2回目が遅すぎる(${Math.round(ms)}ms)`).toBeLessThan(5);
    await reset();
  }
}

test("二度押しの穴: 名前のカードの「作る」「変える」「やめる」の2回目で、メモの画面へ移らない", async ({ page }, info) => {
  const h = stockHousehold(info, SUITE);
  seedShopping(h, ["しょうゆ", "卵"]);
  await openShoppingList(page, info, 1, SUITE);
  await expect(rowOf(page, "卵")).toBeVisible();
  const stays = async () => {
    await page.waitForTimeout(600);
    await expect(page.locator("h1")).toHaveText("買い物");
    await expect(page.locator('li[data-entry] [aria-checked="true"]')).toHaveCount(0);
  };
  const reload = async () => {
    await page.goto("stock/shopping-list/");
    await expect(rowOf(page, "卵")).toBeVisible();
  };
  for (const gap of [0, 150, 250]) {
    await tapTwiceWithin(page, gap, reload, async () => {
      await page.getByRole("button", { name: "リストを足す" }).click();
      return page.getByRole("button", { name: "やめる" });
    });
    await stays();
  }
  const dropNewTab = async () => {
    sql(`delete from public.shopping_tab where household_id = '${h}' and id <> household_id`);
    await reload();
  };
  await tapTwiceWithin(page, 150, dropNewTab, async () => {
    await page.getByRole("button", { name: "リストを足す" }).click();
    await page.getByLabel("新しいリストの名前").fill("週末");
    return page.getByRole("button", { name: "作る" });
  });
  await stays();
  await expect.poll(() => tabNames(page)).toEqual(["買い物リスト", "週末"]);
  const nameBack = async () => {
    await expect.poll(() => tabNames(page)).toEqual(["買い物リスト", "日曜"]);
    sql(`update public.shopping_tab set name = '週末' where household_id = '${h}' and name = '日曜'`);
    await page.reload();
    await expect.poll(() => tabNames(page)).toEqual(["買い物リスト", "週末"]);
  };
  await tapTwiceWithin(page, 150, nameBack, async () => {
    await chooseMenu(page, "リストの名前を変える");
    await page.getByLabel("リストの名前", { exact: true }).fill("日曜");
    return page.getByRole("button", { name: "変える" });
  });
  await stays();
  await expect.poll(() => tabNames(page)).toEqual(["買い物リスト", "日曜"]);
});

test("個数: 下のタブのすぐ上の行で開くと、開いた部分が見える所まで送られる。二度押しでも消えない。見えているときは動かない", async ({ page }, info) => {
  const h = stockHousehold(info, SUITE);
  const names = Array.from({ length: 14 }, (_, i) => `品物${String(i + 1).padStart(2, "0")}`);
  sql(`insert into public.shopping_list (household_id, tab_id, name, source, sort_order)
    select '${h}', '${h}', n.name, 'manual', n.ord from unnest(array[${names.map((n) => `'${n}'`).join(", ")}]) with ordinality as n (name, ord)`);
  await openShoppingList(page, info, 1, SUITE);
  await expect(rowOf(page, "品物14")).toBeVisible();
  const limit = () => page.evaluate(() => document.querySelector("[data-bottom-stack]")?.getBoundingClientRect().top ?? window.innerHeight);
  const bottom = async (n: string) => {
    const b = (await rowOf(page, n).boundingBox())!;
    return b.y + b.height;
  };
  const scrollY = () => page.evaluate(() => window.scrollY);
  for (const [n, gap] of [["品物10", null], ["品物14", 150]] as const) {
    // 行の下端を、下のタブのすぐ上に合わせる
    const stack = await limit();
    await page.evaluate((d) => window.scrollBy(0, d), (await bottom(n)) - stack + 2);
    const open = rowOf(page, n).getByRole("button", { name: `${n}の個数` });
    if (gap === null) await open.click();
    else await tapTwice(page, open, gap);
    await page.waitForTimeout(500);
    await expect(page.getByRole("button", { name: `${n}を消す` })).toBeVisible();
    expect(await bottom(n)).toBeLessThanOrEqual((await limit()) + 0.5);
    await open.click();
  }
  await expect(page.locator("li[data-entry]")).toHaveCount(14);
  await rowOf(page, "品物05").evaluate((el) => el.scrollIntoView({ block: "center" }));
  const at = await scrollY();
  await rowOf(page, "品物05").getByRole("button", { name: "品物05の個数" }).click();
  await page.waitForTimeout(300);
  expect(await scrollY()).toBe(at);
});

test("個数: ×1 を押して 1〜99 で変えられ、保存される。在庫登録の個数には使わない", async ({ page }, info) => {
  const h = stockHousehold(info, SUITE);
  seedShopping(h, ["牛乳"]);
  await openShoppingList(page, info, 1, SUITE);
  const open = rowOf(page, "牛乳").getByRole("button", { name: /^牛乳の個数/ });
  await expect(open).toHaveText("×1");
  await openRow(page, "牛乳");
  await expect(rowOf(page, "牛乳").getByRole("button", { name: "牛乳を1減らす" })).toHaveAttribute("aria-disabled", "true");
  for (let i = 0; i < 4; i++) await rowOf(page, "牛乳").getByRole("button", { name: "牛乳を1増やす" }).click();
  await rowOf(page, "牛乳").getByRole("button", { name: "牛乳を1減らす" }).click();
  await expect(open).toHaveText("×4");
  await open.click();
  await expect(page.getByRole("button", { name: "牛乳を消す" })).toHaveCount(0);
  await expect.poll(() => dbEntry(h, "牛乳")?.quantity, wait).toBe(4);
  await page.reload();
  await expect(open).toHaveText("×4");
  await checkbox(page, "牛乳").click();
  await chooseMenu(page, "在庫に登録(1件)");
  await expect(page.locator("h1")).toHaveText("在庫に登録");
  await expect(page.getByRole("textbox", { name: "牛乳の個数" })).toHaveValue("1");
});

test("並べ替え: つまみで動かすと保存され、足した品物は一番下に載る。キーボードの上下でも動く", async ({ page }, info) => {
  const h = stockHousehold(info, SUITE);
  seedShopping(h, ["しょうゆ", "卵", "牛乳", "納豆"]);
  await openShoppingList(page, info, 1, SUITE);
  await expect(rowOf(page, "納豆")).toBeVisible();
  await dragTo(page, "しょうゆ", "牛乳");
  await expect.poll(() => rowNames(page)).toEqual(["卵", "牛乳", "しょうゆ", "納豆"]);
  await page.waitForTimeout(200);
  // 上の行の個数を開いたままつかむと、閉じて詰まるが、つかんだ行は指の所に残る
  await rowOf(page, "卵").getByRole("button", { name: "卵の個数" }).click();
  await dragTo(page, "納豆", "納豆", false);
  const held = page.getByRole("button", { name: "納豆を並べ替える" });
  const at = (await held.boundingBox())!;
  const target = (await rowOf(page, "しょうゆ").boundingBox())!; // 閉じて詰まったあとの場所
  await page.mouse.move(at.x + 22, target.y + target.height * 0.4, { steps: 6 });
  const moved = (await held.boundingBox())!;
  expect(Math.abs(moved.y + 22 - (target.y + target.height * 0.4))).toBeLessThanOrEqual(8); // 指の所にある
  await page.mouse.up();
  await expect.poll(() => rowNames(page)).toEqual(["卵", "牛乳", "納豆", "しょうゆ"]);
  await page.waitForTimeout(200);
  await dragTo(page, "納豆", "卵");
  await expect.poll(() => rowNames(page)).toEqual(["納豆", "卵", "牛乳", "しょうゆ"]);
  for (const n of ["しょうゆ", "卵", "牛乳", "納豆"]) await expect(checkbox(page, n)).not.toBeChecked();
  await addManual(page, "豆乳");
  await rowOf(page, "豆乳").getByRole("button", { name: "豆乳を並べ替える" }).focus();
  await page.keyboard.press("ArrowUp");
  const want = ["納豆", "卵", "牛乳", "豆乳", "しょうゆ"];
  await expect.poll(() => rowNames(page)).toEqual(want);
  await expect.poll(() => dbEntries(h).map((e) => e.name), wait).toEqual(want);
  await page.reload();
  await expect.poll(() => rowNames(page)).toEqual(want);
});

test("まとめて消す: チェックした行だけが消え、元に戻せる。残量の品物は ○ のまま", async ({ page }, info) => {
  const h = stockHousehold(info, SUITE);
  seedShopping(h, ["しょうゆ", "卵", "牛乳"]);
  const settled = trackWrites(page);
  await openShoppingList(page, info, 1, SUITE);
  await expect(page.getByRole("button", { name: "まとめて消す" })).toHaveCount(0);
  await checkbox(page, "しょうゆ").click();
  await page.waitForTimeout(400); // 行が動いた直後は反応しない
  await checkbox(page, "牛乳").click();
  await page.waitForTimeout(400);
  await page.getByRole("button", { name: "まとめて消す" }).click();
  await expect(page.getByText("買ったもの2件を消しました")).toBeVisible();
  await expect.poll(() => rowNames(page)).toEqual(["卵"]);
  await undo(page);
  await expect.poll(() => rowNames(page)).toEqual(["卵", "しょうゆ", "牛乳"]);
  await expect(checkbox(page, "牛乳")).toBeChecked();
  await page.getByRole("button", { name: "まとめて消す" }).click();
  await settled();
  expect(dbEntries(h).map((e) => e.name)).toEqual(["卵"]);
  expect(sql(`select stock_level from public.item where household_id = '${h}' and name = 'しょうゆ'`)[0].stock_level).toBe("full");
});

test("2人: タブ・個数・並びが、もう片方に10秒以内に出る。電波の無い間のタブと行も、戻ると届く", async ({ page, browser }, info) => {
  test.setTimeout(120_000);
  const h = stockHousehold(info, SUITE);
  seedShopping(h, ["しょうゆ", "卵"]);
  await openShoppingList(page, info, 1, SUITE);
  const context = await browser.newContext(contextOptions(info.project.use));
  const other = await context.newPage();
  await openShoppingList(other, info, 2, SUITE);
  await expect(rowOf(other, "卵")).toBeVisible();
  await openRow(page, "卵");
  await rowOf(page, "卵").getByRole("button", { name: "卵を1増やす" }).click();
  await expect(rowOf(other, "卵").getByRole("button", { name: "卵の個数 2" })).toBeVisible(wait);
  await dragTo(page, "しょうゆ", "卵");
  await expect.poll(() => rowNames(other), wait).toEqual(["卵", "しょうゆ"]);
  await goOffline(page);
  await newTab(page, "週末");
  await addManual(page, "のり");
  await expect(tabChip(other, "週末")).toHaveCount(0);
  await goOnline(page);
  await expect(tabChip(other, "週末")).toBeVisible(wait);
  await expect(tabChip(other, "買い物リスト")).toHaveAttribute("aria-pressed", "true"); // 相手の開いているタブは変わらない
  await tabChip(other, "週末").click();
  await expect(rowOf(other, "のり")).toBeVisible(wait);
  await context.close();
});

test("更新の前の版の端末のデータ(タブの無い写し・送信待ち)は、最初のタブのものとして開き、送られる", async ({ page }, info) => {
  const h = stockHousehold(info, SUITE);
  const who = stockWho(info, 1, SUITE);
  const userId = String(sql(`select m.user_id from public.member m join auth.users u on u.id = m.user_id where u.email = '${who.email}'`)[0].user_id);
  await page.goto("manifest.webmanifest"); // 画面(と端末の保存)を起こさずに、同じ場所で古い形のデータを作る
  await page.evaluate(
    ({ h, userId }) =>
      new Promise<void>((resolve, reject) => {
        const open = indexedDB.open("motchiri-family", 10); // Dexie の version(1)
        open.onupgradeneeded = () => {
          for (const [store, key] of [["shoppingList", "id"], ["shoppingMemo", "householdId"], ["outbox", "seq"], ["meta", "key"]]) open.result.createObjectStore(store, { keyPath: key });
        };
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const t = open.result.transaction(["outbox", "meta"], "readwrite");
          t.objectStore("meta").put({ key: "owner", value: { householdId: h, userId } });
          t.objectStore("outbox").put({ seq: 1, kind: "insert_manual", id: crypto.randomUUID(), name: "古い版の豆腐", at: new Date().toISOString() });
          t.objectStore("outbox").put({ seq: 2, kind: "set_memo", body: "古い版のメモ", at: new Date().toISOString() });
          t.oncomplete = () => (open.result.close(), resolve());
        };
      }),
    { h, userId },
  );
  await openShoppingList(page, info, 1, SUITE);
  await expect(rowOf(page, "古い版の豆腐")).toBeVisible(wait);
  await expect.poll(() => dbEntry(h, "古い版の豆腐")?.tab_id, wait).toBe(h);
  await expect.poll(() => dbMemo(h), wait).toBe("古い版のメモ");
});

// ---- スクリーンショットと検査(見える範囲と -scrolled) ----
async function runChecks(page: Page) {
  expect(await findHorizontalOverflow(page)).toBeNull();
  expect(await findSmallInputs(page)).toEqual([]);
  expect(await findSmallTapTargets(page)).toEqual([]);
  expect(await findBottomOverlap(page)).toBeNull();
}
async function shoot(page: Page, info: TestInfo, name: string) {
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(300);
  await page.screenshot({ path: shotPath(info, `tl-${name}`) });
  await runChecks(page);
  if (await page.evaluate(() => document.documentElement.scrollHeight > window.innerHeight + 4)) {
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await page.waitForTimeout(200);
    await page.screenshot({ path: shotPath(info, `tl-${name}-scrolled`) });
    await runChecks(page);
  }
  await page.evaluate(() => window.scrollTo(0, 0));
}

test("スクリーンショット: 空・リスト・個数・スワイプ・並べ替え・メニュー・名前・多いタブ・メモ", async ({ page }, info) => {
  test.setTimeout(120_000);
  const h = stockHousehold(info, SUITE);
  seedSupplies(h);
  await openShoppingList(page, info, 1, SUITE);
  await expect(page.getByText("「買い物リスト」は空です")).toBeVisible();
  await expect(page.getByRole("button", { name: /^いつもの・減ったものを追加/ })).toBeVisible();
  await shoot(page, info, "empty");
  seedShopping(h, ["食器用洗剤", "牛乳", "卵", "ほうれん草", "食パン", "鶏もも肉"]);
  await page.reload();
  await expect(rowOf(page, "牛乳")).toBeVisible();
  await newTab(page, "日曜のコストコ");
  await tabChip(page, "買い物リスト").click();
  await writeMemo(page, info, "牛乳は低脂肪\nレジ袋を持っていく");
  await page.waitForTimeout(400); // 名前のカードが閉じた直後は反応しない
  await checkbox(page, "牛乳").click();
  await shoot(page, info, "list");
  await openRow(page, "卵");
  await rowOf(page, "卵").getByRole("button", { name: "卵を1増やす" }).click();
  await shoot(page, info, "quantity");
  await rowOf(page, "卵").getByRole("button", { name: "卵の個数" }).click();
  for (const [name, ratio] of [["swipe", 0.3], ["swipe-full", 0.6]] as const) {
    await swipe(page, "ほうれん草", ratio, false);
    await page.screenshot({ path: shotPath(info, `tl-${name}`) });
    if (ratio < 0.5) {
      await page.mouse.up();
      await page.waitForTimeout(400);
    }
  }
  await page.mouse.up();
  await expect(page.getByText("ほうれん草を消しました")).toBeVisible();
  await shoot(page, info, "removed");
  await dragTo(page, "食パン", "卵", false);
  await page.waitForTimeout(250);
  await page.screenshot({ path: shotPath(info, "tl-sorting") });
  await page.mouse.up();
  await page.getByRole("button", { name: "このリストの操作" }).click();
  await expect(page.getByRole("menuitem")).toHaveCount(4);
  await page.waitForTimeout(200);
  await page.screenshot({ path: shotPath(info, "tl-menu") });
  expect(await findSmallTapTargets(page)).toEqual([]);
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "リストを足す" }).click();
  await shoot(page, info, "name");
  await page.getByRole("button", { name: "やめる" }).click();
  for (const n of ["ドラッグストア", "クリスマスの準備", "ホームセンター"]) await newTab(page, n);
  await shoot(page, info, "many-tabs");
  if (isPhone(info)) {
    await page.getByRole("link", { name: /買い物メモ/ }).click();
    await expect(page.locator("h1")).toHaveText("買い物メモ");
    await shoot(page, info, "memo");
  }
});
