import { expect, test } from "@playwright/test";
import { choreHousehold, choreId, choreNames, choreRow, dbChore, dbLogs, doneButton, noteId, openChores, resetChores, seedChores } from "./chores-helpers";
import { contextOptions } from "./shopping-helpers";
import { sql } from "./db";

// やることと覚書の振る舞い(要件定義 §9。名前の先頭が要件の ID)。世帯は C-<project>。
test.describe.configure({ mode: "serial" });
const wait = { timeout: 10_000 };

test.beforeEach(({}, info) => {
  resetChores(choreHousehold(info));
  seedChores(choreHousehold(info));
});

test("CH-F05・F06・F07: 一覧の行、期限の昇順・降順、期限なしは最後、期限切れだけ赤", async ({ page }, info) => {
  await openChores(page, info);
  await expect(doneButton(page, "換気扇の掃除")).toBeVisible();
  expect(await choreNames(page)).toEqual([
    "換気扇の掃除", "布団干し", "浄水カートリッジの交換", "エアコンのフィルター掃除", "火災警報器の点検", "防災リュックの中身の確認", "カーテンの洗濯", "排水口の洗浄",
  ]);
  await expect(choreRow(page, "換気扇の掃除")).toContainText("12/20");
  await expect(choreRow(page, "換気扇の掃除")).toContainText("期限切れ・前回 9/20");
  await expect(choreRow(page, "浄水カートリッジの交換")).toContainText("金・2027");
  await expect(choreRow(page, "火災警報器の点検")).toContainText("まだやっていない");
  await expect(page.getByText("期限切れ")).toHaveCount(1); // 今日が期限の布団干しは期限切れではない
  const color = (text: string) => page.getByText(text, { exact: true }).evaluate((el) => getComputedStyle(el).color);
  expect(await color("12/20")).not.toBe(await color("12/26"));

  await page.getByRole("button", { name: "期限が遠い順" }).click();
  expect(await choreNames(page)).toEqual([
    "防災リュックの中身の確認", "火災警報器の点検", "エアコンのフィルター掃除", "浄水カートリッジの交換", "布団干し", "換気扇の掃除", "カーテンの洗濯", "排水口の洗浄",
  ]);
});

test("CH-F01: 名前だけで追加できる。名前が空なら止まる。期限と間隔を入れて追加できる", async ({ page }, info) => {
  const h = choreHousehold(info);
  await openChores(page, info);
  await page.getByRole("link", { name: "やることを追加" }).click();
  // キャンセルすると、何も足さずに一覧へ戻る
  await page.getByLabel("名前").fill("足さない");
  await page.getByRole("link", { name: "キャンセル" }).click();
  await expect(doneButton(page, "布団干し")).toBeVisible();
  await expect(doneButton(page, "足さない")).toHaveCount(0);
  await page.getByRole("link", { name: "やることを追加" }).click();
  await page.getByRole("button", { name: "追加する" }).click();
  await expect(page.getByText("名前を入れてください")).toBeVisible();
  await page.getByLabel("名前").fill("網戸の掃除");
  await page.getByRole("button", { name: "追加する" }).click();
  await expect(choreRow(page, "網戸の掃除")).toContainText("まだやっていない");
  await expect.poll(() => dbChore(h, "網戸の掃除"), wait).toEqual({ due_on: null, interval_count: null, interval_unit: null });

  await page.getByRole("link", { name: "やることを追加" }).click();
  await page.getByLabel("名前").fill("保険の見直し");
  await page.getByLabel("期限", { exact: true }).fill("2027-04-01");
  await page.getByLabel("間隔の単位").selectOption({ label: "年ごと" });
  await page.getByLabel("間隔の数").fill("2");
  await page.getByRole("button", { name: "追加する" }).click();
  await expect(choreRow(page, "保険の見直し")).toContainText("4/1");
  await expect.poll(() => dbChore(h, "保険の見直し"), wait).toEqual({ due_on: "2027-04-01", interval_count: 2, interval_unit: "year" });
});

test("CH-F02: 「やった」→ 今日と、間隔からの次の期限が入っていて、そのまま記録できる", async ({ page }, info) => {
  const h = choreHousehold(info);
  await openChores(page, info);
  await doneButton(page, "換気扇の掃除").click();
  const sheet = page.getByRole("dialog");
  await expect(sheet.getByLabel("やった日")).toHaveValue("2026-12-26");
  await expect(sheet.getByLabel("次の期限", { exact: true })).toHaveValue("2027-03-26");
  // キャンセルでは何も変わらない
  await sheet.getByRole("button", { name: "キャンセル" }).click();
  await expect(sheet).toHaveCount(0);
  expect(dbLogs(h, "換気扇の掃除")).toHaveLength(3);

  await doneButton(page, "換気扇の掃除").click();
  await sheet.getByRole("button", { name: "記録する" }).click();
  await expect(choreRow(page, "換気扇の掃除")).toContainText("前回 12/26");
  await expect(choreRow(page, "換気扇の掃除")).toContainText("3/26");
  await expect.poll(() => dbChore(h, "換気扇の掃除")?.due_on, wait).toBe("2027-03-26");
  expect(dbLogs(h, "換気扇の掃除")[0]).toBe("2026-12-26");
});

test("CH-F02: 日付を指定できる。次の期限は、直しても空にしてもよい。間隔が無ければ空から始まる", async ({ page }, info) => {
  const h = choreHousehold(info);
  await openChores(page, info);
  const sheet = page.getByRole("dialog");
  await doneButton(page, "換気扇の掃除").click();
  await sheet.getByLabel("やった日").fill("2026-12-24");
  await expect(sheet.getByLabel("次の期限", { exact: true })).toHaveValue("2027-03-24");
  await sheet.getByRole("button", { name: "次の期限を空にする" }).click();
  await sheet.getByRole("button", { name: "記録する" }).click();
  await expect.poll(() => dbChore(h, "換気扇の掃除")?.due_on, wait).toBeNull();
  expect(dbLogs(h, "換気扇の掃除")[0]).toBe("2026-12-24");

  await doneButton(page, "火災警報器の点検").click();
  await expect(sheet.getByLabel("次の期限", { exact: true })).toHaveValue("");
  await sheet.getByLabel("次の期限", { exact: true }).fill("2027-12-01");
  await sheet.getByRole("button", { name: "記録する" }).click();
  await expect.poll(() => dbChore(h, "火災警報器の点検")?.due_on, wait).toBe("2027-12-01");
});

test("CH-F01・F04: 編集は自動で保存。期限の候補は、押すまで入らない", async ({ page }, info) => {
  const h = choreHousehold(info);
  await openChores(page, info);
  await choreRow(page, "換気扇の掃除").getByRole("link").click();
  await expect(page.getByText("最後にやった日+間隔")).toHaveCount(0); // 候補が今の期限と同じ
  await page.getByLabel("間隔の数").fill("4");
  await page.getByLabel("間隔の数").blur();
  await expect(page.getByText("最後にやった日+間隔 = 2027/1/20(水)")).toBeVisible();
  await expect.poll(() => dbChore(h, "換気扇の掃除"), wait).toEqual({ due_on: "2026-12-20", interval_count: 4, interval_unit: "month" });
  await page.getByRole("button", { name: "この日にする" }).click();
  await expect.poll(() => dbChore(h, "換気扇の掃除")?.due_on, wait).toBe("2027-01-20");
  await page.getByRole("button", { name: "期限を空にする" }).click();
  await expect.poll(() => dbChore(h, "換気扇の掃除")?.due_on, wait).toBeNull();
  await page.getByLabel("間隔の数").fill("0");
  await page.getByLabel("間隔の数").blur();
  await expect(page.getByText("1〜999 の数を入れてください")).toBeVisible();
  await page.getByLabel("間隔の単位").selectOption({ label: "なし" });
  await page.getByLabel("名前").fill("換気扇とフードの掃除");
  await page.getByLabel("名前").blur();
  await expect.poll(() => dbChore(h, "換気扇とフードの掃除"), wait).toEqual({ due_on: null, interval_count: null, interval_unit: null });
});

test("CH-F03: 履歴を見る・直す・消す。期限は変わらない", async ({ page }, info) => {
  const h = choreHousehold(info);
  await openChores(page, info);
  await choreRow(page, "換気扇の掃除").getByRole("link").click();
  await expect(page.getByRole("button", { name: /の記録を直す$/ })).toHaveCount(3);
  await page.getByRole("button", { name: "2026/9/20(日)の記録を直す" }).click();
  await page.getByRole("dialog").getByLabel("やった日", { exact: true }).fill("2026-09-22");
  await page.getByRole("button", { name: "保存", exact: true }).click();
  await expect.poll(() => dbLogs(h, "換気扇の掃除"), wait).toEqual(["2026-09-22", "2026-06-14", "2026-03-08"]);

  await page.getByRole("button", { name: "2026/3/8(日)の記録を直す" }).click();
  await page.getByRole("button", { name: "この記録を削除" }).click();
  const confirm = page.getByRole("alertdialog");
  await expect(confirm).toContainText("3/8(日)の記録を削除しますか");
  await confirm.getByRole("button", { name: "キャンセル" }).click();
  await page.getByRole("button", { name: "この記録を削除" }).click();
  await confirm.getByRole("button", { name: "削除する" }).click();
  await expect(page.getByRole("button", { name: /の記録を直す$/ })).toHaveCount(2);
  await expect.poll(() => dbLogs(h, "換気扇の掃除"), wait).toEqual(["2026-09-22", "2026-06-14"]);
  expect(dbChore(h, "換気扇の掃除").due_on).toBe("2026-12-20");

  // 過去の日付を後から足しても、今の期限のまま
  await page.getByRole("button", { name: "日付を指定して記録" }).click();
  await page.getByRole("dialog").getByLabel("やった日").fill("2026-01-10");
  await expect(page.getByRole("dialog").getByLabel("次の期限", { exact: true })).toHaveValue("2026-12-20");
  await page.getByRole("button", { name: "記録する", exact: true }).click();
  await expect.poll(() => dbLogs(h, "換気扇の掃除"), wait).toEqual(["2026-09-22", "2026-06-14", "2026-01-10"]);
});

test("CH-F01: 削除は確認してから。記録も消える", async ({ page }, info) => {
  const h = choreHousehold(info);
  await openChores(page, info);
  await choreRow(page, "換気扇の掃除").getByRole("link").click();
  await page.getByRole("button", { name: "このやることを削除" }).click();
  await expect(page.getByRole("alertdialog")).toContainText("「換気扇の掃除」を削除しますか");
  await page.getByRole("button", { name: "キャンセル" }).click();
  await expect(page.getByRole("alertdialog")).toHaveCount(0);
  expect(dbChore(h, "換気扇の掃除")).toBeDefined();
  await page.getByRole("button", { name: "このやることを削除" }).click();
  await page.getByRole("button", { name: "削除する" }).click();
  await expect(page.locator("h1")).toHaveText("やること");
  await expect(choreRow(page, "換気扇の掃除")).toHaveCount(0);
  await expect.poll(() => dbChore(h, "換気扇の掃除"), wait).toBeUndefined();
});

test("NT-F01・F02: 覚書を追加・編集・削除する。更新が新しい順", async ({ page }, info) => {
  const h = choreHousehold(info);
  const titles = () => page.locator("main li a > span:first-child").allInnerTexts();
  const body = (t: string) => sql(`select body from public.note where household_id = '${h}' and title = '${t}'`)[0]?.body;
  await openChores(page, info);
  await page.getByRole("navigation", { name: "やることの画面" }).filter({ visible: true }).getByRole("link", { name: "覚書" }).click();
  await expect(page.locator("h1")).toHaveText("覚書");
  expect(await titles()).toEqual(["地震が起きたら", "防災グッズの状況", "クローゼット上の棚を整理したい", "粗大ごみの出し方"]);

  await page.getByRole("link", { name: "覚書を追加" }).click();
  await page.getByRole("button", { name: "追加する" }).click();
  await expect(page.getByText("題名を入れてください")).toBeVisible();
  await page.getByLabel("題名").fill("町内会のこと");
  await page.getByLabel("本文").fill("当番は春");
  await page.getByRole("button", { name: "追加する" }).click();
  await expect(page.locator("main li").first()).toContainText("町内会のこと");
  await expect.poll(() => body("町内会のこと"), wait).toBe("当番は春");

  // 打つのを止めると保存される。すぐ画面を離れても消えない
  await page.getByRole("link", { name: /^粗大ごみの出し方/ }).click();
  await page.getByLabel("本文").fill("電話で申し込む");
  await expect.poll(() => body("粗大ごみの出し方"), wait).toBe("電話で申し込む");
  await page.getByLabel("本文").fill("ネットで申し込む");
  await page.getByRole("link", { name: "覚書にもどる" }).click();
  await expect.poll(() => body("粗大ごみの出し方"), wait).toBe("ネットで申し込む");
  await expect(page.locator("h1")).toHaveText("覚書");

  await page.getByRole("link", { name: /^町内会のこと/ }).click();
  await page.getByRole("button", { name: "この覚書を削除" }).click();
  await expect(page.getByRole("alertdialog")).toContainText("「町内会のこと」を削除しますか");
  await page.getByRole("button", { name: "削除する" }).click();
  await expect(page.locator("h1")).toHaveText("覚書");
  await expect.poll(() => body("町内会のこと"), wait).toBeUndefined();
});

test("NT-F03: アーカイブすると一覧から消え、見られて、戻せる", async ({ page }, info) => {
  await openChores(page, info);
  await page.goto(`chores/note-edit/?id=${noteId(choreHousehold(info), "防災グッズの状況")}`);
  await page.getByRole("button", { name: "アーカイブする" }).click();
  await expect(page.locator("h1")).toHaveText("覚書");
  await expect(page.locator("main li", { hasText: "防災グッズの状況" })).toHaveCount(0);
  await page.getByRole("button", { name: "その他" }).click();
  await page.getByRole("menuitem", { name: "アーカイブした覚書" }).click();
  await expect(page.locator("h1")).toHaveText("アーカイブした覚書");
  await expect(page.locator("main li").first()).toContainText("防災グッズの状況");
  await page.getByRole("link", { name: /^防災グッズの状況/ }).click();
  await expect(page.getByLabel("本文")).toHaveValue(/簡易トイレ/);
  await page.getByRole("link", { name: "アーカイブにもどる" }).click();
  await page.getByRole("button", { name: "防災グッズの状況を戻す" }).click();
  await expect(page.getByRole("button", { name: "防災グッズの状況を戻す" })).toHaveCount(0);
  await page.getByRole("link", { name: "覚書にもどる" }).click();
  await expect(page.locator("main li", { hasText: "防災グッズの状況" })).toBeVisible();
});

test("2人: 片方の記録が、もう片方の画面にそのまま出る", async ({ page, browser }, info) => {
  await openChores(page, info);
  const context = await browser.newContext(contextOptions(info.project.use));
  const other = await context.newPage();
  await openChores(other, info, 2);
  await expect(doneButton(other, "布団干し")).toBeVisible();
  await doneButton(page, "布団干し").click();
  await page.getByRole("button", { name: "記録する", exact: true }).click();
  await expect(choreRow(other, "布団干し")).toContainText("前回 12/26", wait);
  await expect(choreRow(other, "布団干し")).toContainText("1/9", wait);
  await context.close();
});

test("保存に失敗したら、画面が元に戻って知らせる。電波が無いときは変えられない", async ({ page }, info) => {
  const h = choreHousehold(info);
  await openChores(page, info);
  await page.route(/\/rest\/v1\/chore_log/, (route) => (route.request().method() === "POST" ? route.abort("connectionfailed") : route.continue()));
  await doneButton(page, "布団干し").click();
  await page.getByRole("button", { name: "記録する", exact: true }).click();
  await expect(page.getByText("布団干しを保存できませんでした。")).toBeVisible({ timeout: 15_000 });
  await expect(choreRow(page, "布団干し")).toContainText("前回 12/12");
  expect(dbChore(h, "布団干し").due_on).toBe("2026-12-26");

  await page.evaluate(() => window.dispatchEvent(new Event("offline")));
  await expect(page.getByText("やることは見られますが、変えられません。")).toBeVisible();
  await doneButton(page, "布団干し").click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByText("電波のある所で操作してください", { exact: true })).toBeVisible();
});

test("PT-04: トップの入口から入り、トップへ戻れる", async ({ page }, info) => {
  await openChores(page, info);
  await page.goto("");
  await page.getByRole("link", { name: "やること" }).click();
  await expect(page.locator("h1")).toHaveText("やること");
  await page.getByRole("link", { name: "トップ" }).filter({ visible: true }).first().click();
  await expect(page.locator("h1")).toHaveText("もっちりファミリー");
  // 消えたやることの URL
  const gone = choreId(choreHousehold(info), "布団干し");
  resetChores(choreHousehold(info));
  await page.goto(`chores/edit/?id=${gone}`);
  await expect(page.getByText("やることがありません")).toBeVisible();
});
