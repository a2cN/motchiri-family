import { expect, test, type Page, type TestInfo } from "@playwright/test";
import { findBottomOverlap, findHorizontalOverflow, findSmallInputs, findSmallTapTargets } from "./checks";
import { sql } from "./db";
import { addManual, checkbox, chooseMenu, contextOptions, dbEntries, dragTo, goOffline, goOnline, HOLD_MS, memoBox, removeRow, rowNames, rowOf, swipe, tabChip, trackWrites, wait, writeMemo } from "./shopping-helpers";
import { openShoppingList, resetMasters, resetShopping, seedShopping, seedStock, seedSupplies, shotPath, stockHousehold } from "./stock-helpers";

// 買い物リストの売り場順(docs/design/stock-route/): ジャンルごとのまとまり・並び順の画面・行のジャンル・かごに入れた・リストが1つも無い状態・品物だけの登録。
// 世帯は R-<project>。ファイルの中は順に流す。
test.describe.configure({ mode: "default" });
const SUITE = "route" as const;
const isPhone = (i: TestInfo) => i.project.name === "iphone-portrait";
/** 画面のまとまり: [見出し, 品物…] */
const groups = (page: Page) =>
  page.locator("[data-group]").evaluateAll((els) => els.map((el) => [(el as HTMLElement).dataset.group, ...[...el.querySelectorAll("[data-entry-name]")].map((n) => n.textContent)]));
const itemRow = (h: string, name: string) =>
  sql(`select i.item_kind, i.tracking, g.name as genre, u.name as unit, i.restock_at_count, (select count(*)::int from public.item_stock s where s.item_id = i.id) as stocks
    from public.item i left join public.genre g on g.id = i.genre_id left join public.unit u on u.id = i.unit_id where i.household_id = '${h}' and i.name = '${name}'`)[0];
const genreNames = (h: string) => sql(`select name from public.genre where household_id = '${h}' order by sort_order`).map((r) => r.name);
const openQty = (page: Page, name: string) => rowOf(page, name).getByRole("button", { name: new RegExp(`^${name}の個数`) }).click();
const undo = (page: Page) => page.getByRole("button", { name: "元に戻す" }).click();
const settle = (page: Page) => page.waitForTimeout(400); // 行が動いた直後は反応しない
async function second(page: Page, info: TestInfo) {
  const context = await page.context().browser()!.newContext(contextOptions(info.project.use));
  const other = await context.newPage();
  await openShoppingList(other, info, 2, SUITE);
  return other;
}

test.beforeEach(async ({}, info) => {
  const h = stockHousehold(info, SUITE);
  resetMasters(h);
  resetShopping(h);
  seedStock(h);
  seedSupplies(h);
});

test("ジャンルごとに分かれる。知らない品物は「その他」。行でジャンルを選ぶと品物として覚え、ほかのタブの同じ品物も動く。在庫は増えない", async ({ page }, info) => {
  test.setTimeout(90_000);
  const h = stockHousehold(info, SUITE);
  seedShopping(h, ["食器用洗剤", "牛乳", "納豆", "卵", "ほうれん草", "鶏もも肉"]);
  await openShoppingList(page, info, 1, SUITE);
  await addManual(page, "豆腐");
  await addManual(page, "紙皿");
  await expect.poll(() => groups(page)).toEqual([["野菜・果物", "ほうれん草"], ["肉", "鶏もも肉"], ["卵・乳製品", "牛乳", "卵"], ["日用品", "食器用洗剤"], ["その他", "納豆", "豆腐", "紙皿"]]);
  await page.getByRole("button", { name: "リストを足す" }).click();
  await page.getByLabel("新しいリストの名前").fill("明日");
  await page.getByRole("button", { name: "作る" }).click();
  await addManual(page, "豆腐");
  await settle(page); // 名前のカードが閉じた直後も反応しない
  // 食材のジャンル
  await openQty(page, "豆腐");
  await page.getByLabel("ジャンル").selectOption({ label: "冷凍食品" });
  await expect(page.getByText("豆腐を「冷凍食品」に入れました")).toBeVisible();
  await expect.poll(() => groups(page)).toEqual([["冷凍食品", "豆腐"]]);
  await expect.poll(() => itemRow(h, "豆腐"), wait).toMatchObject({ item_kind: "food", tracking: "count", genre: "冷凍食品", unit: "個", restock_at_count: null, stocks: 0 });
  await tabChip(page, "買い物リスト").click();
  await expect.poll(async () => (await groups(page)).find((g) => g[0] === "冷凍食品")).toEqual(["冷凍食品", "豆腐"]);
  // 日用品
  await openQty(page, "紙皿");
  await page.getByLabel("ジャンル").selectOption({ label: "日用品" });
  await expect.poll(async () => (await groups(page)).find((g) => g[0] === "日用品")).toEqual(["日用品", "食器用洗剤", "紙皿"]);
  await expect.poll(() => itemRow(h, "紙皿"), wait).toMatchObject({ item_kind: "supply", genre: null, stocks: 0 });
  await settle(page);
  // もうある品物: 食材は食材のジャンルだけ。日用品は選べない
  await openQty(page, "牛乳");
  expect(await page.getByLabel("ジャンル").locator("option").allTextContents()).not.toContain("日用品");
  await page.getByLabel("ジャンル").selectOption({ label: "飲み物" });
  await expect.poll(() => itemRow(h, "牛乳")?.genre, wait).toBe("飲み物");
  await settle(page);
  await openQty(page, "食器用洗剤");
  await expect(rowOf(page, "食器用洗剤").getByText("ジャンル: 日用品")).toBeVisible();
  await expect(page.getByLabel("ジャンル")).toHaveCount(0);
  // 登録しただけの品物は「減ったもの」に数えない(もとからの しょうゆ・ティッシュペーパー だけ)
  await expect(page.getByRole("button", { name: "いつもの・減ったものを追加(2件)" })).toBeVisible();
  await page.reload();
  await expect.poll(async () => (await groups(page)).map((g) => g[0])).toEqual(["野菜・果物", "肉", "卵・乳製品", "冷凍食品", "飲み物", "日用品", "その他"]);
});

test("チェック: 一番下の「かごに入れた」へ滑り、外すと元の場所へ戻る。動いた直後は反応しない。動きを減らす設定では滑らない", async ({ page }, info) => {
  const h = stockHousehold(info, SUITE);
  seedShopping(h, ["牛乳", "卵", "ほうれん草", "鶏もも肉"]);
  await openShoppingList(page, info, 1, SUITE);
  const start = [["野菜・果物", "ほうれん草"], ["肉", "鶏もも肉"], ["卵・乳製品", "牛乳", "卵"]];
  await expect.poll(() => groups(page)).toEqual(start);
  // 押した直後: 滑っている。その間の押し(もう一度)は効かない
  const moving = await page.evaluate(async () => {
    const find = () => [...document.querySelectorAll<HTMLElement>("li[data-entry]")].find((li) => li.querySelector("[data-entry-name]")!.textContent === "ほうれん草")!;
    find().querySelector<HTMLElement>('[role="checkbox"]')!.click();
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    const n = find().getAnimations().length;
    find().querySelector<HTMLElement>('[role="checkbox"]')!.click();
    return n;
  });
  expect(moving).toBeGreaterThan(0);
  await expect.poll(() => groups(page)).toEqual([...start.slice(1), ["かごに入れた", "ほうれん草"]]);
  await settle(page);
  await expect(checkbox(page, "ほうれん草")).toBeChecked();
  await expect(page.getByRole("button", { name: "ほうれん草を並べ替える" })).toHaveCount(0); // つまみは無い
  await checkbox(page, "牛乳").click();
  await expect.poll(() => groups(page)).toEqual([["肉", "鶏もも肉"], ["卵・乳製品", "卵"], ["かごに入れた", "牛乳", "ほうれん草"]]);
  await settle(page);
  // 外す(キーボード): 元の場所へ戻り、フォーカスも残る
  await checkbox(page, "牛乳").focus();
  await page.keyboard.press("Space");
  await expect.poll(() => groups(page)).toEqual([["肉", "鶏もも肉"], ["卵・乳製品", "牛乳", "卵"], ["かごに入れた", "ほうれん草"]]);
  await expect(checkbox(page, "牛乳")).toBeFocused();
  await settle(page);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await checkbox(page, "卵").click();
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(r)));
  expect(await rowOf(page, "卵").evaluate((el) => el.getAnimations().length)).toBe(0);
});

test("並べ替えは同じジャンルの中だけ。別のジャンルの所まで動かしても、まとまりは変わらない", async ({ page }, info) => {
  const h = stockHousehold(info, SUITE);
  seedShopping(h, ["牛乳", "卵", "ヨーグルト", "ほうれん草", "鶏もも肉"]);
  const settled = trackWrites(page);
  await openShoppingList(page, info, 1, SUITE);
  await expect(rowOf(page, "卵")).toBeVisible();
  await dragTo(page, "ヨーグルト", "ほうれん草");
  const want = [["野菜・果物", "ほうれん草"], ["肉", "鶏もも肉"], ["卵・乳製品", "ヨーグルト", "牛乳", "卵"]];
  await expect.poll(() => groups(page)).toEqual(want);
  await settled();
  await page.reload();
  await expect.poll(() => groups(page)).toEqual(want);
});

test("つまみ: 押してすぐ動かすと並べ替えにならず、スクロールに任せる。少し押し続けたときだけ持ち上がり、画面は止まる", async ({ page }, info) => {
  const h = stockHousehold(info, SUITE);
  seedShopping(h, ["牛乳", "卵", "ヨーグルト"]);
  await openShoppingList(page, info, 1, SUITE);
  await expect(rowOf(page, "ヨーグルト")).toBeVisible();
  const handle = page.getByRole("button", { name: "牛乳を並べ替える" });
  await handle.evaluate((el) => el.scrollIntoView({ block: "center" }));
  expect(await handle.evaluate((el) => getComputedStyle(el).touchAction)).toBe("pan-y");
  /** 指の動きを止めたか(止めなければ、ブラウザがスクロールする) */
  const held = () => handle.evaluate((el) => !el.dispatchEvent(new Event("touchmove", { bubbles: true, cancelable: true })));
  const b = (await handle.boundingBox())!;
  const lifted = page.locator("li[data-lifted]");
  // すぐ動かして、そのまま持ち続ける
  await page.mouse.move(b.x + 22, b.y + 22);
  await page.mouse.down();
  await page.mouse.move(b.x + 22, b.y + 150, { steps: 6 });
  expect(await held()).toBe(false);
  await page.waitForTimeout(HOLD_MS);
  await expect(lifted).toHaveCount(0);
  await page.mouse.up();
  expect(await rowNames(page)).toEqual(["牛乳", "卵", "ヨーグルト"]);
  // 押し続けると持ち上がり、動かせる
  await page.mouse.move(b.x + 22, b.y + 22);
  await page.mouse.down();
  await expect(lifted).toHaveCount(1);
  expect(await held()).toBe(true);
  await page.mouse.move(b.x + 22, b.y + 170, { steps: 6 });
  await page.mouse.up();
  await expect(lifted).toHaveCount(0);
  expect(await held()).toBe(false);
  await expect.poll(async () => (await rowNames(page))[0]).toBe("卵");
});

test("ジャンルの並び順: ⋯ から開き、つまみ・キーで動かすと保存され、2人のリストの並びが変わる。電波が無いと変えられない", async ({ page }, info) => {
  test.setTimeout(120_000);
  const h = stockHousehold(info, SUITE);
  seedShopping(h, ["牛乳", "ほうれん草", "食器用洗剤", "納豆"]);
  await openShoppingList(page, info, 1, SUITE);
  const other = await second(page, info);
  await expect(rowOf(other, "牛乳")).toBeVisible();
  await chooseMenu(page, "ジャンルの並び順");
  await expect(page.locator("h1")).toHaveText("ジャンルの並び順");
  const rows = page.locator("li[data-genre]");
  const order = () => rows.evaluateAll((els) => els.map((e) => (e as HTMLElement).dataset.genre));
  await expect.poll(order).toEqual(["野菜・果物", "魚", "肉", "調味料", "卵・乳製品", "お菓子", "冷凍食品", "主食(米・パン・麺)", "飲み物", "日用品", "その他"]);
  // 日用品を野菜の前へ(つまみ)
  const handle = page.getByRole("button", { name: "日用品を並べ替える" });
  await handle.evaluate((el) => el.scrollIntoView({ block: "center" }));
  const from = (await handle.boundingBox())!;
  const to = (await rows.first().boundingBox())!;
  await page.mouse.move(from.x + 22, from.y + 22);
  await page.mouse.down();
  await page.waitForTimeout(HOLD_MS);
  await page.mouse.move(from.x + 22, Math.max(to.y + 4, 100), { steps: 12 });
  await expect.poll(async () => (await rows.first().boundingBox())!.y > (await page.locator('li[data-genre="日用品"]').boundingBox())!.y, wait).toBe(true); // 画面の外なら、端で送られる
  await page.mouse.up();
  await expect(rows.first()).toHaveAttribute("data-genre", "日用品");
  await page.getByRole("button", { name: "その他を並べ替える" }).press("ArrowUp");
  await expect(rows.nth(9)).toHaveAttribute("data-genre", "その他");
  await expect.poll(() => genreNames(h).filter((n) => ["日用品", "その他", "飲み物", "野菜・果物"].includes(String(n))), wait).toEqual(["日用品", "野菜・果物", "その他", "飲み物"]);
  await expect.poll(async () => (await groups(other)).map((g) => g[0]), wait).toEqual(["日用品", "野菜・果物", "卵・乳製品", "その他"]);
  // あとで足したジャンルは「その他」の手前。日用品は、食材のジャンルの選択肢・マスタに出ない
  await page.goto("stock/masters/");
  await page.getByLabel("新しいジャンル").fill("缶詰");
  await page.getByLabel("新しいジャンル").press("Enter");
  await expect.poll(() => genreNames(h).indexOf("缶詰") + 1, wait).toBe(genreNames(h).indexOf("その他"));
  await expect(page.locator("[data-master-row]", { hasText: "日用品" })).toHaveCount(0);
  await page.goto("stock/genre-order/");
  await expect(rows.first()).toHaveAttribute("data-genre", "日用品");
  await goOffline(page);
  await expect(page.getByText("並び順は見られますが、変えられません")).toBeVisible();
  await page.getByRole("button", { name: "その他を並べ替える" }).press("ArrowUp");
  await expect(page.getByText("電波のある所で操作してください", { exact: true })).toBeVisible();
  await other.context().close();
});

test("リストが1つも無い: 最後の1つを消すと、入力欄・メモ・⋯ も消える。元に戻すと品物ごと戻る。2人で同じ状態になり、作れば使える", async ({ page }, info) => {
  test.setTimeout(120_000);
  const h = stockHousehold(info, SUITE);
  seedShopping(h, ["牛乳"]);
  await openShoppingList(page, info, 1, SUITE);
  const other = await second(page, info);
  await writeMemo(page, info, "低脂肪");
  await chooseMenu(page, "リストを消す");
  const none = (p: Page) => p.getByRole("heading", { name: "買い物リストはありません" });
  await expect(none(page)).toBeVisible();
  for (const gone of [page.locator('input[id^="shopping-add-"]'), page.getByRole("button", { name: "このリストの操作" }), page.getByRole("button", { name: "リストを足す" }), page.getByText("買い物メモ")]) await expect(gone).toHaveCount(0);
  await expect(none(other)).toBeVisible(wait);
  await undo(page);
  await expect(rowOf(page, "牛乳")).toBeVisible();
  if (isPhone(info)) await expect(page.getByRole("link", { name: /低脂肪/ })).toBeVisible();
  else await expect(memoBox(page)).toHaveValue("低脂肪");
  await expect(rowOf(other, "牛乳")).toBeVisible(wait);
  // もう一度消して、読み直しても無いまま。メモの画面を直接開いても同じ
  const settled = trackWrites(page);
  await chooseMenu(page, "リストを消す");
  await expect(none(page)).toBeVisible();
  await settled();
  expect(sql(`select count(*)::int as n from public.shopping_tab where household_id = '${h}' and deleted_at is null`)[0].n).toBe(0);
  await page.reload();
  await expect(none(page)).toBeVisible();
  await page.goto("stock/shopping-memo/");
  await expect(none(page)).toBeVisible();
  await page.getByRole("link", { name: "買い物リストを開く" }).click();
  await page.getByRole("button", { name: "リストを作る" }).click();
  await page.getByLabel("新しいリストの名前").fill("今日");
  await page.getByRole("button", { name: "作る" }).click();
  await expect(page.getByText("「今日」は空です")).toBeVisible();
  await page.waitForTimeout(700);
  await addManual(page, "卵");
  await expect(rowOf(other, "卵")).toBeVisible(wait);
  await other.context().close();
});

test("品物だけの登録: 在庫は増えず、買い物リストの候補とジャンルに使われる。日用品は 0個 で一覧に出る", async ({ page }, info) => {
  test.setTimeout(90_000);
  const h = stockHousehold(info, SUITE);
  await openShoppingList(page, info, 1, SUITE);
  await page.goto("stock/item-new/?from=stock");
  await page.getByRole("button", { name: "品物だけ" }).click();
  await expect(page.getByText("在庫の数は増えません。買い物リストの候補とジャンルに使います。")).toBeVisible();
  for (const hidden of ["管理のしかた", "個数", "単位", "場所", "補充の目安"]) await expect(page.getByRole("group", { name: hidden, exact: true })).toHaveCount(0);
  await expect(page.getByLabel("購入日")).toHaveCount(0);
  await page.locator("#item-new-name").fill("油揚げ");
  await page.locator("#item-new-name").blur();
  await page.getByRole("button", { name: "登録する" }).click();
  await expect(page.getByText("ジャンルを選んでください")).toBeVisible();
  await page.locator("#item-new-genre").selectOption({ label: "冷凍食品" });
  await page.getByRole("button", { name: "登録する" }).click();
  await expect(page.getByText("油揚げを登録しました")).toBeVisible();
  await expect.poll(() => itemRow(h, "油揚げ"), wait).toMatchObject({ item_kind: "food", tracking: "count", genre: "冷凍食品", unit: "個", restock_at_count: null, stocks: 0 });
  await expect(page.getByRole("button", { name: "品物だけ" })).toHaveAttribute("aria-pressed", "true"); // 続けて登録できる
  await page.getByRole("button", { name: "日用品", exact: true }).click();
  await page.locator("#item-new-name").fill("紙皿");
  await page.locator("#item-new-name").blur();
  await page.getByRole("button", { name: "登録する" }).click();
  await expect.poll(() => itemRow(h, "紙皿"), wait).toMatchObject({ item_kind: "supply", stocks: 0 });
  await page.goto("stock/supply/");
  await expect(page.locator("li", { hasText: "紙皿" })).toContainText("0");
  await page.goto("stock/shopping-list/");
  await page.locator('input[id^="shopping-add-"]:visible').fill("油");
  await page.getByRole("group", { name: "品物名の候補" }).getByRole("button", { name: "油揚げ" }).click();
  await expect.poll(() => groups(page)).toEqual([["冷凍食品", "油揚げ"]]);
});

test("在庫に登録: 数なし。新しい品物は品物だけが入り、もうある品物は在庫の数が変わらず、どちらもリストから消える", async ({ page }, info) => {
  const h = stockHousehold(info, SUITE);
  seedShopping(h, ["牛乳", "卵"]);
  const stocks = () => sql(`select coalesce(sum(s.quantity), 0)::float8 as n from public.item_stock s where s.household_id = '${h}'`)[0].n;
  const before = Number(stocks());
  await openShoppingList(page, info, 1, SUITE);
  await addManual(page, "豆腐");
  for (const n of ["牛乳", "卵", "豆腐"]) {
    await checkbox(page, n).click();
    await settle(page);
  }
  await chooseMenu(page, "在庫に登録(3件)");
  await page.getByRole("group", { name: "豆腐の登録するもの" }).getByRole("button", { name: "品物だけ" }).click();
  await expect(page.getByRole("textbox", { name: "豆腐の個数" })).toHaveCount(0);
  await page.getByRole("group", { name: "卵の在庫の数" }).getByRole("button", { name: "足さない" }).click();
  await page.getByLabel("ジャンル", { exact: true }).selectOption({ label: "その他" });
  await page.getByRole("button", { name: "1件を在庫に登録する" }).click();
  await expect(page.getByText("1件を在庫に登録しました")).toBeVisible();
  await expect(page.locator("li[data-entry]")).toHaveCount(0);
  await expect.poll(() => dbEntries(h), wait).toEqual([]);
  expect(itemRow(h, "豆腐")).toMatchObject({ genre: "その他", unit: "個", stocks: 0 });
  expect(Number(stocks())).toBe(before + 1); // 牛乳の1つだけ
  // 全部「足さない」なら、リストから消すだけ
  seedShopping(h, ["卵"]);
  await page.reload();
  await checkbox(page, "卵").click();
  await chooseMenu(page, "在庫に登録(1件)");
  await page.getByRole("group", { name: "卵の在庫の数" }).getByRole("button", { name: "足さない" }).click();
  await page.getByRole("button", { name: "リストから消す" }).click();
  await expect(page.getByText("1件をリストから消しました")).toBeVisible();
  expect(Number(stocks())).toBe(before + 1);
});

test("電波の知らせが出入りしても、メモの入力欄は動かない。消した通知が出ている間も、最後の行まで見える", async ({ page }, info) => {
  const h = stockHousehold(info, SUITE);
  seedShopping(h, ["牛乳", "卵", "ほうれん草", "鶏もも肉", "納豆", "マヨネーズ", "食器用洗剤", "ゴミ袋", "にんじん", "キャベツ"]);
  await openShoppingList(page, info, 1, SUITE);
  await expect(rowOf(page, "牛乳")).toBeVisible();
  // 最後の行(その他の納豆)
  await removeRow(page, "ゴミ袋");
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  const toast = page.locator("[data-sonner-toast]").first();
  await expect(toast).toBeVisible();
  const last = (await rowNames(page)).at(-1)!;
  const row = (await rowOf(page, last).boundingBox())!;
  expect(row.y + row.height).toBeLessThanOrEqual((await toast.boundingBox())!.y);
  if (isPhone(info)) await page.goto("stock/shopping-memo/");
  await expect(memoBox(page)).toBeVisible();
  const top = () => memoBox(page).evaluate((el) => el.getBoundingClientRect().top + window.scrollY);
  const at = await top();
  await goOffline(page);
  await expect(page.getByText("電波がありません")).toBeVisible();
  expect(Math.abs((await top()) - at)).toBeLessThanOrEqual(0.5);
  await goOnline(page);
  await expect(page.getByText("電波がありません")).toHaveCount(0);
  expect(Math.abs((await top()) - at)).toBeLessThanOrEqual(0.5);
});

test("電波が無い所で: チェック・並べ替え・まとまりはそのまま使え、ジャンルは変えられない旨が出る", async ({ page }, info) => {
  const h = stockHousehold(info, SUITE);
  seedShopping(h, ["牛乳", "卵"]);
  await openShoppingList(page, info, 1, SUITE);
  await expect(rowOf(page, "卵")).toBeVisible();
  await goOffline(page);
  await addManual(page, "豆腐");
  await expect.poll(() => groups(page)).toEqual([["卵・乳製品", "牛乳", "卵"], ["その他", "豆腐"]]);
  await openQty(page, "豆腐");
  await expect(rowOf(page, "豆腐").getByText("ジャンルを変えるには、電波が要ります。")).toBeVisible();
  await settle(page); // 開いた直後は反応しない
  await checkbox(page, "牛乳").click();
  await expect.poll(() => groups(page)).toEqual([["卵・乳製品", "卵"], ["その他", "豆腐"], ["かごに入れた", "牛乳"]]);
});

// ---- スクリーンショットと検査 ----
async function shoot(page: Page, info: TestInfo, name: string) {
  const checks = async () => {
    expect(await findHorizontalOverflow(page)).toBeNull();
    expect(await findSmallInputs(page)).toEqual([]);
    expect(await findSmallTapTargets(page)).toEqual([]);
    expect(await findBottomOverlap(page)).toBeNull();
  };
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(350);
  await page.screenshot({ path: shotPath(info, `sr-${name}`) });
  await checks();
  if (await page.evaluate(() => document.documentElement.scrollHeight > window.innerHeight + 4)) {
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await page.waitForTimeout(200);
    await page.screenshot({ path: shotPath(info, `sr-${name}-scrolled`) });
    await checks();
  }
  await page.evaluate(() => window.scrollTo(0, 0));
}

test("スクリーンショット: まとまり・行のジャンル・スワイプ・並び順・リストなし・品物だけ・数なしの在庫登録", async ({ page }, info) => {
  test.setTimeout(120_000);
  const h = stockHousehold(info, SUITE);
  seedShopping(h, ["食器用洗剤", "牛乳", "卵", "ほうれん草", "鶏もも肉", "ティッシュペーパー"]);
  await openShoppingList(page, info, 1, SUITE);
  await addManual(page, "誕生日のろうそく");
  await checkbox(page, "牛乳").click();
  await settle(page);
  await checkbox(page, "食器用洗剤").click();
  await shoot(page, info, "list");
  await openQty(page, "誕生日のろうそく");
  await expect(page.getByLabel("ジャンル")).toBeVisible();
  await shoot(page, info, "genre");
  await openQty(page, "誕生日のろうそく");
  await swipe(page, "ほうれん草", 0.3, false);
  await page.screenshot({ path: shotPath(info, "sr-swipe") });
  await page.mouse.up();
  await settle(page);
  await checkbox(page, "誕生日のろうそく").click();
  await chooseMenu(page, "在庫に登録(3件)");
  await page.getByRole("button", { name: "品物だけ" }).click();
  await page.getByRole("button", { name: "足さない" }).click();
  await shoot(page, info, "check-in");
  await page.getByRole("link", { name: "もどる" }).click();
  await chooseMenu(page, "ジャンルの並び順");
  await expect(page.locator("li[data-genre]").first()).toBeVisible();
  await shoot(page, info, "genre-order");
  await page.goto("stock/item-new/?from=stock");
  await shoot(page, info, "item-new");
  await page.getByRole("button", { name: "品物だけ" }).click();
  await shoot(page, info, "item-only");
  await page.goto("stock/shopping-list/");
  await chooseMenu(page, "リストを消す");
  await expect(page.getByText("買い物リストはありません")).toBeVisible();
  await page.waitForTimeout(6500); // 通知が消えるまで
  await shoot(page, info, "none");
  await page.getByRole("button", { name: "リストを作る" }).click();
  await page.getByRole("button", { name: "作る", exact: true }).click();
  await shoot(page, info, "name-error");
});
