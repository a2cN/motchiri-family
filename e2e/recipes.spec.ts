import { expect, test, type Locator, type Page, type TestInfo } from "@playwright/test";
import { loginWith } from "./auth-helpers";
import { findBottomOverlap, findHorizontalOverflow, findSmallInputs, findSmallTapTargets } from "./checks";
import { sql } from "./db";
import { FIXED_NOW, resetMasters, resetShopping, seedStock, shootScreen, stockHousehold, stockWho } from "./stock-helpers";

// レシピ決め補助(要件定義 §10、正典 docs/design/recipes/)。世帯は project ごと。時計は 2026-10-23(金)正午に固定。
test.describe.configure({ mode: "default" }); // 上から順に。毎回入れ直すので、1件落ちても残りを流す
const SUITE = "recipes" as const;

type Seed = { name: string; genre: string; category: string; tags?: string[]; active: number; total: number; cooked?: string[]; ingredients?: [string, string, string][]; steps?: string; url?: string };
const RECIPES: Seed[] = [
  { name: "豚汁", genre: "和食", category: "汁物", tags: ["野菜たっぷり", "作り置き"], active: 20, total: 40, cooked: ["2026-08-01", "2026-09-10"], url: "https://example.com/tonjiru",
    ingredients: [["豚こま肉", "200", "g"], ["大根", "1/4", "本"], ["にんじん", "1", "本"], ["味噌", "4", "大さじ"]], steps: "大根とにんじんを切る。\n豚肉を炒める。\nだし汁で煮て、味噌を溶く。" },
  { name: "肉じゃが", genre: "和食", category: "主菜", tags: ["作り置き"], active: 25, total: 50, cooked: ["2026-10-20"], ingredients: [["じゃがいも", "4", "個"], ["にんじん", "2", "本"]], steps: "煮る。" },
  { name: "ほうれん草のおひたし", genre: "和食", category: "副菜", tags: ["野菜たっぷり"], active: 10, total: 15, ingredients: [["ほうれん草", "1", "束"]], steps: "ゆでる。" },
  { name: "キーマカレー", genre: "洋食", category: "主菜", active: 20, total: 35, url: "https://example.com/keema" },
  { name: "焼きうどん", genre: "和食", category: "主食", active: 15, total: 20, ingredients: [["冷凍うどん", "2", "袋"]], steps: "炒める。" },
];
const q = (s: string) => `'${s.replace(/'/g, "''")}'`;

function seed(h: string, recipes = RECIPES) {
  resetMasters(h);
  resetShopping(h);
  sql(`do $$ begin
    delete from public.recipe where household_id = '${h}';
    delete from public.recipe_genre where household_id = '${h}';
    delete from public.recipe_category where household_id = '${h}';
    delete from public.recipe_tag where household_id = '${h}' and not is_protected;
    insert into public.recipe_genre (household_id, name, created_at) values ('${h}', '和食', '2026-01-01'), ('${h}', '洋食', '2026-01-02'), ('${h}', '中華', '2026-01-03');
    insert into public.recipe_category (household_id, name, created_at) values ('${h}', '主菜', '2026-01-01'), ('${h}', '副菜', '2026-01-02'), ('${h}', '汁物', '2026-01-03'), ('${h}', '主食', '2026-01-04');
    insert into public.recipe_tag (household_id, name, created_at) values ('${h}', '作り置き', '2026-01-01'), ('${h}', '冷凍できる', '2026-01-02');
  end $$`);
  recipes.forEach((r, n) =>
    sql(`with r as (
      insert into public.recipe (household_id, name, genre_id, category_id, active_minutes, total_minutes, url, steps, created_at)
      select '${h}', ${q(r.name)}, g.id, c.id, ${r.active}, ${r.total}, ${q(r.url ?? "")}, ${q(r.steps ?? "")}, timestamptz '2026-06-01' - ${n} * interval '1 day'
      from public.recipe_genre g, public.recipe_category c where g.household_id = '${h}' and g.name = ${q(r.genre)} and c.household_id = '${h}' and c.name = ${q(r.category)} returning id
    ), i as (
      insert into public.recipe_ingredient (household_id, recipe_id, name, amount, unit, sort_order)
      select '${h}', r.id, x.name, x.amount, x.unit, x.n from r, (values ${[...(r.ingredients ?? []), ["-", "", ""]].map((x, k) => `(${q(x[0])}, ${q(x[1])}, ${q(x[2])}, ${k})`).join(",")}) x (name, amount, unit, n) where x.name <> '-'
    ), t as (
      insert into public.recipe_tag_link (household_id, recipe_id, tag_id)
      select '${h}', r.id, t.id from r, public.recipe_tag t where t.household_id = '${h}' and t.name = any (array[${(r.tags ?? []).map(q).join(",")}]::text[])
    )
    insert into public.recipe_cook (household_id, recipe_id, cooked_on)
    select '${h}', r.id, d from r, unnest(array[${(r.cooked ?? []).map(q).join(",")}]::date[]) d`),
  );
}
const setPlan = (h: string, names: string[]) =>
  sql(`insert into public.meal_plan_item (household_id, recipe_id, sort_order)
    select '${h}', r.id, x.n from unnest(array[${names.map(q).join(",")}]) with ordinality x (name, n) join public.recipe r on r.household_id = '${h}' and r.name = x.name`);

async function open(page: Page, info: TestInfo, path = "recipes/", who: 1 | 2 = 1) {
  await page.clock.setFixedTime(FIXED_NOW);
  await loginWith(page, stockWho(info, who, SUITE));
  await page.goto(path);
}
const heading = (page: Page, name: string) => expect(page.getByRole("heading", { level: 1, name, exact: true })).toBeVisible();
const count = (h: string, name: string) =>
  Number(sql(`select count(*) as n from public.recipe_cook c join public.recipe r on r.id = c.recipe_id where r.household_id = '${h}' and r.name = ${q(name)} and c.deleted_at is null`)[0].n);
const id = (h: string, name: string) => sql(`select id from public.recipe where household_id = '${h}' and name = ${q(name)}`)[0].id;
const planNames = (h: string) =>
  sql(`select r.name from public.meal_plan_item p join public.recipe r on r.id = p.recipe_id where p.household_id = '${h}' order by p.sort_order`).map((r) => r.name);

test.beforeEach(({}, info) => seed(stockHousehold(info, SUITE)));

test("トップから入り、絞り込みとレシピの表示(RC-F03・F04・F07)", async ({ page }, info) => {
  await open(page, info, "");
  await page.getByRole("link", { name: "レシピ" }).click();
  await heading(page, "レシピ");
  const list = page.getByRole("list", { name: "レシピの一覧" });
  await expect(list.getByRole("link")).toHaveCount(5);
  await expect(list.getByRole("link", { name: /豚汁/ })).toContainText("前回 9/10");
  await page.getByRole("button", { name: "タグ", exact: true }).click();
  await page.getByRole("button", { name: "野菜たっぷり" }).click();
  await expect(list.getByRole("link")).toHaveCount(2);
  await list.getByRole("link", { name: /豚汁/ }).click();
  await heading(page, "豚汁");
  // 戻っても、絞り込みは残る(評価 F15)
  await page.goBack();
  await expect(list.getByRole("link")).toHaveCount(2);
  await list.getByRole("link", { name: /豚汁/ }).click();
  await expect(page.getByText("2回", { exact: true })).toBeVisible();
  await expect(page.getByText("大さじ4")).toBeVisible();
});

test("手で登録し、直し、消して戻す(RC-F01)", async ({ page }, info) => {
  await open(page, info);
  await page.getByRole("button", { name: "レシピを追加" }).click();
  await page.getByRole("button", { name: /手で入力する/ }).click();
  await heading(page, "レシピの登録");
  await page.getByRole("button", { name: "保存する" }).click();
  await expect(page.getByText("名前を入れてください")).toBeVisible();
  await page.getByLabel("名前", { exact: true }).fill("親子丼");
  await page.getByLabel("リンク").fill("https://example.com/oyako");
  await page.getByRole("button", { name: "保存する" }).click();
  await heading(page, "親子丼");
  await expect(page.getByText("材料と手順はまだありません。")).toBeVisible();
  await page.getByRole("button", { name: "編集" }).click();
  await page.getByRole("button", { name: "材料を足す" }).click();
  await expect(page.getByLabel("材料1の品名")).toBeFocused();
  await page.getByLabel("材料1の品名").fill("鶏もも肉");
  await page.getByRole("button", { name: "作り置き" }).click();
  await page.getByRole("button", { name: "保存する" }).click();
  await expect(page.getByText("鶏もも肉")).toBeVisible();
  await page.getByRole("button", { name: "その他" }).click();
  await page.getByRole("button", { name: "このレシピを消す" }).click();
  await heading(page, "レシピ");
  await expect(page.getByRole("link", { name: /親子丼/ })).toHaveCount(0);
  await page.getByRole("button", { name: "元に戻す" }).click();
  await expect(page.getByRole("link", { name: /親子丼/ })).toBeVisible();
});

test("取り込む: 読めない文は残し、読めたら編集画面で直してから保存(RC-F02・F08、OD-recipes-16)", async ({ page }, info) => {
  await open(page, info, "recipes/import/");
  const pasted = page.getByLabel(/返ってきた結果/);
  const read = page.getByRole("button", { name: "読み取って編集へ" });
  await pasted.fill("レシピです");
  await read.click();
  await expect(page.getByText(/読み取れませんでした/)).toBeVisible();
  await expect(pasted).toHaveValue("レシピです");
  const json = '結果: {"name":"","genre":"中華","category":"炒め物","active_minutes":15,"ingredients":[{"name":"豆腐","amount":"1","unit":"丁"}],"steps":["切る","煮る"]}';
  await pasted.fill(json);
  await read.click();
  await heading(page, "レシピの登録");
  await expect(page.getByText(/まだ保存していません/)).toBeVisible();
  await expect(page.getByText(/「炒め物」は登録に無いので、付けていません/)).toBeVisible();
  await expect(page.getByLabel("ジャンル").locator("option:checked")).toHaveText("中華");
  await expect(page.getByLabel("手順2", { exact: true })).toHaveValue("煮る");
  // 戻っても、貼った文は残る
  await page.getByRole("link", { name: "取り込む" }).click();
  await expect(pasted).toHaveValue(json);
  await read.click();
  // 空いていた名前と、付かなかったカテゴリを自分で入れる
  await page.getByRole("button", { name: "保存する" }).click();
  await expect(page.getByText("名前を入れてください")).toBeVisible();
  await page.getByLabel("名前", { exact: true }).fill("麻婆豆腐");
  await page.getByLabel("カテゴリ").selectOption({ label: "主菜" });
  await expect(page.getByText(/は登録に無いので/)).toHaveCount(0); // 選んだら知らせから消える(評価 F20)
  await page.getByRole("button", { name: "保存する" }).click();
  await heading(page, "麻婆豆腐");
  await expect(page.getByText("主菜", { exact: true })).toBeVisible();
  await expect(page.getByText("1丁")).toBeVisible();
});

test("もうあるレシピに取り込む: 同じレシピの編集画面に入り、増えない(RC-F02)", async ({ page }, info) => {
  const h = stockHousehold(info, SUITE);
  await open(page, info, `recipes/import/?id=${id(h, "キーマカレー")}`);
  await page.getByLabel(/返ってきた結果/).fill('{"name":"キーマカレー","ingredients":[{"name":"ひき肉","amount":"300","unit":"g"}],"steps":["炒める"]}');
  await page.getByRole("button", { name: "読み取って編集へ" }).click();
  await heading(page, "レシピの編集");
  await expect(page.getByLabel("リンク")).toHaveValue("https://example.com/keema");
  await page.getByRole("button", { name: "保存する" }).click();
  await heading(page, "キーマカレー");
  await expect(page.getByText("ひき肉")).toBeVisible();
  expect(Number(sql(`select count(*) as n from public.recipe where household_id = '${h}'`)[0].n)).toBe(RECIPES.length);
});

test("手順: 1行ずつ足す。Enter で次の行、途中で分ける、空の行は消える、貼ると行ごとに分かれる(RC-F01)", async ({ page }, info) => {
  const h = stockHousehold(info, SUITE);
  await open(page, info, `recipes/edit/?id=${id(h, "ほうれん草のおひたし")}`);
  const step = (n: number) => page.getByLabel(`手順${n}`, { exact: true });
  await expect(step(1)).toHaveValue("ゆでる。");
  await page.getByRole("button", { name: "手順を足す" }).click();
  await expect(step(2)).toBeFocused();
  await page.keyboard.type("絞る");
  await page.keyboard.press("Enter");
  await expect(step(3)).toBeFocused();
  await page.keyboard.press("Enter"); // 空の行では増えない
  await expect(step(4)).toHaveCount(0);
  await page.keyboard.press("Backspace");
  await expect(step(3)).toHaveCount(0);
  await expect(step(2)).toBeFocused();
  await page.keyboard.type("★"); // 前の行の末尾に続く
  await expect(step(2)).toHaveValue("絞る★");
  // 途中で分けて、すぐ消すキーを押すと、元の1行に戻る(OD-recipes-21)
  await page.keyboard.press("ArrowLeft");
  await page.keyboard.press("Enter");
  await expect(step(3)).toHaveValue("★");
  await page.keyboard.press("Backspace");
  await expect(step(2)).toHaveValue("絞る★");
  await page.keyboard.press("Delete");
  await expect(step(2)).toHaveValue("絞る");
  await page.getByRole("button", { name: "手順を足す" }).click();
  await step(3).fill("切る\n\nあえる");
  await expect(step(3)).toHaveValue("切る");
  await expect(step(4)).toHaveValue("あえる");
  // 1行目の後ろで Enter → 間に入る
  await step(1).focus();
  await page.keyboard.press("End");
  await page.keyboard.press("Enter");
  await expect(step(2)).toBeFocused();
  await page.keyboard.type("冷ます");
  await page.getByRole("button", { name: "手順4を消す" }).click();
  await page.getByRole("button", { name: "手順1を消す" }).click();
  await expect(step(1)).toHaveValue("冷ます");
  await expect(page.getByRole("button", { name: "元に戻す" })).toHaveCount(1); // 1つ前の知らせが消えるのを待つ
  await page.getByRole("button", { name: "元に戻す" }).click();
  await expect(step(1)).toHaveValue("ゆでる。");
  await page.getByRole("button", { name: "保存する" }).click();
  await heading(page, "ほうれん草のおひたし");
  expect(sql(`select steps from public.recipe where household_id = '${h}' and name = 'ほうれん草のおひたし'`)[0].steps).toBe("ゆでる。\n冷ます\n絞る\nあえる");
});

test("振り返りを足す・直す・消す(RC-F06)", async ({ page }, info) => {
  await open(page, info);
  await page.getByRole("link", { name: /焼きうどん/ }).click();
  await page.getByRole("button", { name: "振り返りを書く" }).click();
  await page.getByLabel("振り返りの文").fill("しょうゆを足した");
  await page.getByRole("button", { name: "保存する" }).click();
  await expect(page.getByText("しょうゆを足した")).toBeVisible();
  await page.getByRole("button", { name: /の振り返りを直す/ }).click();
  await page.getByLabel("振り返りの文").fill("ソースにした");
  await page.getByRole("button", { name: "保存する" }).click();
  await expect(page.getByText("ソースにした")).toBeVisible();
  await page.getByRole("button", { name: /の振り返りを直す/ }).click();
  await page.getByRole("button", { name: "この振り返りを消す" }).click();
  await expect(page.getByText("ソースにした")).toHaveCount(0);
  await page.getByRole("button", { name: "元に戻す" }).click();
  await expect(page.getByText("ソースにした")).toBeVisible();
});

test("おすすめから組み、「作った」を付け外し、組み直しは決めるまで前の献立が残る(MP-F01〜F04)", async ({ page }, info) => {
  const h = stockHousehold(info, SUITE);
  await open(page, info, "recipes/plan/");
  await page.getByRole("link", { name: "おすすめから組む" }).click();
  await heading(page, "おすすめ");
  const offered = page.getByRole("list", { name: "おすすめの品" });
  await expect(offered.getByRole("listitem")).toHaveCount(4); // 肉じゃがは3日前に作った
  await expect(offered).not.toContainText("肉じゃが");
  await expect(page.getByText(/4品しかない/)).toBeVisible();
  await page.getByRole("button", { name: "品数を減らす" }).click();
  await page.getByRole("button", { name: "品数を減らす" }).click();
  await expect(offered.getByRole("listitem")).toHaveCount(3);
  await expect(offered).toContainText("野菜たっぷり");
  await page.getByRole("button", { name: "この内容で献立にする" }).click();
  await heading(page, "献立");
  await expect(page.getByText("3品のうち0品 作った")).toBeVisible();
  const before = planNames(h);

  const name = String(before[0]);
  const base = count(h, name);
  await page.getByRole("checkbox", { name: `${name}を作った` }).click();
  await expect(page.getByText("3品のうち1品 作った")).toBeVisible();
  await expect.poll(() => count(h, name)).toBe(base + 1);
  await page.getByRole("checkbox", { name: `${name}を作った` }).click();
  await expect(page.getByText("3品のうち0品 作った")).toBeVisible();
  await expect.poll(() => count(h, name)).toBe(base);

  await page.getByRole("link", { name: "献立を組み直す" }).click();
  await heading(page, "おすすめ");
  await page.getByRole("button", { name: "選び直す" }).click();
  await page.goBack();
  await heading(page, "献立");
  expect(planNames(h)).toEqual(before);
});

test("自分で選ぶ: 足しても「作った」は残る(MP-F03)。献立の場で振り返りを書ける", async ({ page }, info) => {
  const h = stockHousehold(info, SUITE);
  setPlan(h, ["豚汁"]);
  await open(page, info, "recipes/plan/");
  await page.getByRole("checkbox", { name: "豚汁を作った" }).click();
  await page.getByRole("button", { name: "豚汁の振り返りを書く" }).click();
  await page.getByLabel("振り返りの文").fill("味噌は少なめ");
  await page.getByRole("button", { name: "保存する" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.getByRole("link", { name: "レシピを足す" }).click();
  await page.getByRole("checkbox", { name: "焼きうどん" }).click();
  await page.getByRole("button", { name: "決める(2品)" }).click();
  await expect(page.getByText("2品のうち1品 作った")).toBeVisible();
  expect(planNames(h)).toEqual(["豚汁", "焼きうどん"]);
});

test("材料を買い物リストへ: まとめる、在庫ありは外す、もうある名前は足さない、元に戻す(MP-F05)", async ({ page }, info) => {
  const h = stockHousehold(info, SUITE);
  seedStock(h);
  sql(`insert into public.shopping_list (household_id, tab_id, name, source) values ('${h}', '${h}', '大根', 'manual')`);
  setPlan(h, ["豚汁", "肉じゃが"]);
  await open(page, info, "recipes/to-shop/");
  const row = (name: string) => page.getByRole("list", { name: "入れる材料" }).getByRole("listitem").filter({ hasText: name });
  await expect(row("にんじん")).toContainText("1本 ＋ 2本");
  await expect(row("にんじん")).toContainText("在庫あり");
  await expect(row("にんじん").getByRole("checkbox")).not.toBeChecked();
  await expect(row("大根")).toContainText("リストにある");
  await row("にんじん").getByRole("checkbox").click();
  await page.getByRole("button", { name: "3件を入れる" }).click();
  await heading(page, "献立");
  const listed = () => sql(`select name, source, item_id is not null as linked from public.shopping_list where household_id = '${h}' and deleted_at is null and source = 'recipe' order by name collate "C"`);
  expect(listed()).toEqual([
    { name: "じゃがいも", source: "recipe", linked: false },
    { name: "にんじん", source: "recipe", linked: true },
    { name: "味噌", source: "recipe", linked: false },
  ]);
  await page.getByRole("button", { name: "元に戻す" }).click();
  await expect.poll(() => listed().length).toBe(0);
});

test("タグとジャンル: 作る、変える、使っていないものだけ消せる(RC-F05、OD-recipes-15)", async ({ page }, info) => {
  await open(page, info, "recipes/tags/");
  await expect(page.getByText("消せないタグ")).toBeVisible();
  await expect(page.getByRole("button", { name: "野菜たっぷりを消す" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "作り置きを消す" })).toHaveCount(0);
  await page.getByLabel("新しいタグ").fill("お弁当");
  await page.getByRole("button", { name: "作る" }).click();
  await expect(page.getByRole("button", { name: "お弁当を消す" })).toBeVisible();
  await page.getByRole("button", { name: "冷凍できるを消す" }).click();
  await expect(page.getByRole("button", { name: "冷凍できるを変更" })).toHaveCount(0);
  await page.goto("recipes/masters/");
  await page.getByRole("button", { name: "和食を変更" }).click();
  await page.getByLabel("和食の名前").fill("洋食");
  await page.getByRole("button", { name: "保存" }).click();
  await expect(page.getByText("同じ名前がもうあります")).toBeVisible();
});

test("相手の変更が反映される(PT-03)", async ({ page, browser }, info) => {
  setPlan(stockHousehold(info, SUITE), ["豚汁"]);
  await open(page, info, "recipes/plan/");
  await expect(page.getByText("1品のうち0品 作った")).toBeVisible();
  const other = await browser.newContext({ ...info.project.use });
  const page2 = await other.newPage();
  await open(page2, info, "recipes/plan/", 2);
  await page2.getByRole("checkbox", { name: "豚汁を作った" }).click();
  await expect(page.getByText("1品のうち1品 作った")).toBeVisible();
  await other.close();
});

test("電波が無いとき: 見られるが、変えられない(OD-recipes-14)", async ({ page, context }, info) => {
  const h = stockHousehold(info, SUITE);
  setPlan(h, ["豚汁"]);
  await open(page, info, "recipes/plan/");
  await expect(page.getByText("1品のうち0品 作った")).toBeVisible();
  await context.setOffline(true);
  await page.evaluate(() => window.dispatchEvent(new Event("offline")));
  await expect(page.getByText("電波がありません")).toBeVisible();
  await page.getByRole("checkbox", { name: "豚汁を作った" }).click();
  await expect(page.getByText("電波のある所で操作してください", { exact: true })).toBeVisible();
  await expect(page.getByRole("checkbox", { name: "豚汁を作った" })).not.toBeChecked();
});

// ---- 評価(2026-12-26)の指摘 ----
const REST = "**/rest/v1/";
/** 書き込みはサーバーに届くが、返事だけが失われる(最初の1回) */
const loseReply = async (page: Page, path: string) => {
  let lost = false;
  await page.route(`${REST}${path}*`, async (route) => {
    if (lost || route.request().method() !== "POST") return route.fallback();
    lost = true;
    await route.fetch();
    await route.abort();
  });
};
const RETRY = "保存できませんでした。電波のよい場所で、もう一度お試しください。";
/** ボタンの中央に、ほかの物が重なっていない */
const uncovered = (button: Locator) =>
  button.evaluate((el) => {
    const r = el.getBoundingClientRect();
    return el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
  });
const leaving = (page: Page) => page.getByRole("dialog", { name: "まだ保存していません" });

test("書きかけで離れるとき: 変えた所があるときだけ確かめる(OD-recipes-17)", async ({ page }, info) => {
  const h = stockHousehold(info, SUITE);
  await open(page, info, `recipes/detail/?id=${id(h, "豚汁")}`);
  const edit = page.getByRole("button", { name: "編集" });
  const back = page.getByRole("link", { name: "レシピにもどる" });
  const name = page.getByLabel("名前", { exact: true });
  await edit.click();
  await heading(page, "レシピの編集");
  await page.goBack(); // 変えていなければ、そのまま戻る
  await heading(page, "豚汁");
  await edit.click();
  await name.fill("豚汁2");
  await back.click();
  await expect(leaving(page)).toBeVisible();
  await page.getByRole("button", { name: "編集を続ける" }).click();
  await expect(name).toHaveValue("豚汁2");
  // ブラウザの戻るでも同じ。2回めも止まる
  for (let i = 0; i < 2; i++) {
    await page.goBack();
    await expect(leaving(page)).toBeVisible();
    await page.getByRole("button", { name: "編集を続ける" }).click();
    await expect(leaving(page)).toHaveCount(0);
    await expect(name).toHaveValue("豚汁2");
  }
  await page.goBack();
  await page.getByRole("button", { name: "保存しないで離れる" }).click();
  await heading(page, "豚汁");
  // 直して元に戻したら、確かめずに1回で戻る
  await edit.click();
  await name.fill("あ");
  await name.fill("豚汁");
  await page.goBack();
  await heading(page, "豚汁");
  // 保存したら確かめない
  await edit.click();
  await name.fill("豚汁3");
  await page.getByRole("button", { name: "保存する" }).click();
  await heading(page, "豚汁3");
  // 振り返りの面
  const body = page.getByLabel("振り返りの文");
  await page.getByRole("button", { name: "振り返りを書く" }).click();
  await body.fill("書きかけ");
  await page.getByRole("button", { name: "閉じる" }).click();
  await expect(leaving(page)).toBeVisible();
  await page.getByRole("button", { name: "編集を続ける" }).click();
  await expect(body).toHaveValue("書きかけ");
  await page.goBack();
  await page.getByRole("button", { name: "保存しないで離れる" }).click();
  await expect(body).toHaveCount(0);
});

test("返事だけが失われて押し直しても、2つにならない", async ({ page }, info) => {
  const h = stockHousehold(info, SUITE);
  setPlan(h, ["豚汁"]);
  await open(page, info, `recipes/detail/?id=${id(h, "焼きうどん")}`);
  await loseReply(page, "recipe_note");
  await loseReply(page, "shopping_list");
  const save = page.getByRole("button", { name: "保存する" });
  await page.getByRole("button", { name: "振り返りを書く" }).click();
  await page.getByLabel("振り返りの文").fill("一度め");
  await save.click();
  await expect(page.getByText(RETRY)).toBeVisible();
  expect(await uncovered(save)).toBe(true);
  await page.getByLabel("振り返りの文").fill("二度め");
  await save.click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  expect(sql(`select body from public.recipe_note where household_id = '${h}'`)).toEqual([{ body: "二度め" }]);

  await page.goto("recipes/to-shop/");
  const add = page.getByRole("button", { name: "4件を入れる" });
  await add.click();
  await expect(page.getByText(RETRY)).toBeVisible();
  expect(await uncovered(add)).toBe(true);
  await add.click();
  await heading(page, "献立");
  expect(Number(sql(`select count(*) as n from public.shopping_list where household_id = '${h}' and source = 'recipe'`)[0].n)).toBe(4);
});

test("「作った」: 通信が切れたら印を戻す。外した印は、遅れて届いても戻らない", async ({ page }, info) => {
  const h = stockHousehold(info, SUITE);
  setPlan(h, ["キーマカレー"]);
  await open(page, info, "recipes/plan/");
  const mark = page.getByRole("checkbox", { name: "キーマカレーを作った" });
  await expect(mark).toBeVisible();
  await page.route(`${REST}**`, (route) => route.abort());
  await mark.click();
  await expect(page.getByText(RETRY)).toBeVisible();
  await expect(mark).not.toBeChecked();
  await page.unroute(`${REST}**`);
  await page.route(`${REST}recipe_cook*`, async (route) => {
    if (route.request().method() === "POST") await new Promise((r) => setTimeout(r, 1500));
    await route.continue();
  });
  await mark.click();
  await expect(mark).toBeChecked();
  const undone = page.waitForResponse((r) => r.url().includes("recipe_cook") && r.request().method() === "PATCH");
  await mark.click();
  await expect(mark).not.toBeChecked();
  await undone;
  expect(count(h, "キーマカレー")).toBe(0);
  await expect(mark).not.toBeChecked();
  await expect(page.getByText("キーマカレーを作った", { exact: true })).toHaveCount(0);
});

test("保存を待つ間: 押せない表示になり、離れたあとは引き戻さない。読み直しだけ失敗しても見られる(OD-recipes-25)", async ({ page }, info) => {
  await open(page, info, "recipes/edit/");
  let release = () => {};
  const held = new Promise<void>((r) => (release = r));
  await page.route(`${REST}rpc/save_recipe`, async (route) => {
    await held;
    await route.continue();
  });
  await page.getByLabel("名前", { exact: true }).fill("遅い保存");
  await page.getByRole("button", { name: "保存する" }).click();
  await expect(page.getByRole("button", { name: "保存しています" })).toBeDisabled();
  await expect(page.getByLabel("名前", { exact: true })).toBeDisabled();
  await page.goBack().catch(() => null);
  await page.getByRole("button", { name: "保存しないで離れる" }).click();
  await expect(page.getByLabel("名前", { exact: true })).toHaveCount(0);
  release();

  await page.goto("recipes/edit/");
  await page.getByLabel("名前", { exact: true }).fill("読み直せない");
  await page.route(`${REST}recipe?*`, (route) => route.abort());
  await page.getByRole("button", { name: "保存する" }).click();
  await heading(page, "読み直せない");
  await expect(page.getByText("材料と手順はまだありません。")).toBeVisible();
});

test("編集: 長い手順は切れず、品名の無い材料は知らせる", async ({ page }, info) => {
  const h = stockHousehold(info, SUITE);
  await open(page, info, `recipes/edit/?id=${id(h, "キーマカレー")}`);
  const lines = Array.from({ length: 60 }, (_, n) => `手順の${n + 1}行目。${"あ".repeat(45)}`);
  await page.getByRole("button", { name: "手順を足す" }).click();
  await page.getByLabel("手順1", { exact: true }).fill(lines.join("\n"));
  await expect(page.getByLabel("手順60", { exact: true })).toHaveValue(lines[59]);
  await page.getByRole("button", { name: "材料を足す" }).click();
  await page.getByLabel("材料1の分量").fill("3");
  await page.getByRole("button", { name: "保存する" }).click();
  await expect(page.getByText(/品名の無い材料があります/)).toBeVisible();
  await expect(page.getByLabel("材料1の品名")).toBeFocused();
  await page.getByLabel("材料1の品名").fill("なす");
  await page.getByRole("button", { name: "保存する" }).click();
  await heading(page, "キーマカレー");
  await expect(page.getByText(lines[59])).toBeVisible();
});

test("献立: ⋯ の「今日 作った」は献立の印と同じ1回。やめても印ごと戻せる(OD-recipes-18・19)", async ({ page }, info) => {
  const h = stockHousehold(info, SUITE);
  setPlan(h, ["豚汁", "焼きうどん"]);
  await open(page, info, `recipes/detail/?id=${id(h, "豚汁")}`);
  const today = async () => {
    await page.getByRole("button", { name: "その他" }).click();
    await page.getByRole("button", { name: "今日 作った" }).click();
  };
  await today();
  await expect(page.getByText("3回", { exact: true })).toBeVisible();
  await expect.poll(() => count(h, "豚汁")).toBe(3);
  sql(`update public.recipe_cook set cooked_on = '2026-10-23' where household_id = '${h}' and cooked_on > '2026-10-23'`); // 日付は DB が付けるので、止めた時計に合わせる
  await page.reload();
  await today();
  await expect(page.getByText("もう「作った」になっています")).toBeVisible();
  await expect.poll(() => count(h, "豚汁")).toBe(3);
  await page.goto("recipes/plan/");
  await expect(page.getByText("2品のうち1品 作った")).toBeVisible();
  await page.getByRole("button", { name: "その他" }).click();
  await page.getByRole("button", { name: "献立をやめる" }).click();
  await expect(page.getByText("献立はまだありません")).toBeVisible();
  await page.getByRole("button", { name: "元に戻す" }).click();
  await expect(page.getByText("2品のうち1品 作った")).toBeVisible();
  await expect(page.getByRole("checkbox", { name: "豚汁を作った" })).toBeChecked();
  expect(planNames(h)).toEqual(["豚汁", "焼きうどん"]);
  expect(count(h, "豚汁")).toBe(3);
  // 絞り込んで0件のときは、理由を出す
  await page.getByRole("link", { name: "レシピを足す" }).click();
  await page.getByRole("button", { name: "ジャンル", exact: true }).click();
  await page.getByRole("button", { name: "中華" }).click();
  await expect(page.getByText("合うレシピがありません。絞り込みを変えてください。")).toBeVisible();
});

// ---- 画面の撮影と検査(PT-06、UI-03・05、R3-19) ----
const SHOTS: { name: string; path: (h: string) => string; ready: (p: Page) => Promise<unknown>; empty?: boolean }[] = [
  { name: "list", path: () => "recipes/", ready: (p) => expect(p.getByRole("list", { name: "レシピの一覧" })).toBeVisible() },
  { name: "empty", path: () => "recipes/", empty: true, ready: (p) => expect(p.getByText("レシピはまだありません")).toBeVisible() },
  { name: "filter", path: () => "recipes/", ready: async (p) => { await p.getByRole("button", { name: "ジャンル", exact: true }).click(); await expect(p.getByRole("dialog")).toBeVisible(); } },
  { name: "detail", path: (h) => `recipes/detail/?id=${id(h, "豚汁")}`, ready: (p) => heading(p, "豚汁") },
  { name: "detail-link", path: (h) => `recipes/detail/?id=${id(h, "キーマカレー")}`, ready: (p) => heading(p, "キーマカレー") },
  { name: "edit", path: (h) => `recipes/edit/?id=${id(h, "豚汁")}`, ready: (p) => expect(p.getByLabel("材料1の品名")).toBeVisible() },
  { name: "edit-leave", path: (h) => `recipes/edit/?id=${id(h, "豚汁")}`, ready: async (p) => { await p.getByLabel("名前", { exact: true }).fill("豚汁2"); await p.goBack(); await expect(leaving(p)).toBeVisible(); } },
  { name: "import", path: () => "recipes/import/", ready: (p) => expect(p.getByRole("button", { name: "指示文をコピー" })).toBeVisible() },
  { name: "imported", path: () => "recipes/import/", ready: async (p) => {
    await p.getByLabel(/返ってきた結果/).fill('{"name":"麻婆豆腐","genre":"中華","category":"炒め物","active_minutes":15,"ingredients":[{"name":"豆腐","amount":"1","unit":"丁"}],"steps":["豆腐を2cmの角に切り、塩を入れた湯で2分ゆでてから、ざるに上げて水を切っておく。","煮る"]}');
    await p.getByRole("button", { name: "読み取って編集へ" }).click();
    await expect(p.getByLabel("手順2", { exact: true })).toBeVisible();
  } },
  { name: "tags", path: () => "recipes/tags/", ready: (p) => expect(p.getByLabel("新しいタグ")).toBeVisible() },
  { name: "masters", path: () => "recipes/masters/", ready: (p) => expect(p.getByLabel("新しいカテゴリ")).toBeVisible() },
  { name: "plan", path: () => "recipes/plan/", ready: (p) => expect(p.getByRole("list", { name: "献立の品" })).toBeVisible() },
  { name: "plan-empty", path: () => "recipes/plan/", empty: true, ready: (p) => expect(p.getByText("献立はまだありません")).toBeVisible() },
  { name: "suggest", path: () => "recipes/suggest/", ready: (p) => expect(p.getByRole("list", { name: "おすすめの品" })).toBeVisible() },
  { name: "pick", path: () => "recipes/pick/", ready: (p) => expect(p.getByRole("list", { name: "レシピを選ぶ" })).toBeVisible() },
  { name: "to-shop", path: () => "recipes/to-shop/", ready: (p) => expect(p.getByRole("list", { name: "入れる材料" })).toBeVisible() },
];
test("画面ごとの撮影と検査", async ({ page }, info) => {
  test.setTimeout(150_000);
  const h = stockHousehold(info, SUITE);
  seedStock(h);
  setPlan(h, ["豚汁", "肉じゃが", "焼きうどん"]);
  sql(`insert into public.recipe_cook (household_id, recipe_id, meal_plan_item_id, cooked_on) select p.household_id, p.recipe_id, p.id, '2026-10-23' from public.meal_plan_item p join public.recipe r on r.id = p.recipe_id where p.household_id = '${h}' and r.name = '焼きうどん'`);
  await open(page, info);
  for (const s of [...SHOTS].sort((a, b) => Number(!!a.empty) - Number(!!b.empty))) {
    await test.step(s.name, async () => {
      if (s.empty) sql(`delete from public.recipe where household_id = '${h}'`);
      await page.goto(s.path(h));
      await s.ready(page);
      for (const part of ["", "-scrolled"]) {
        if (part) await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
        await shootScreen(page, info, `recipes-${s.name}${part}`, false);
        expect.soft(await findHorizontalOverflow(page), `${s.name}${part} 横はみ出し`).toBeNull();
        expect.soft(await findSmallInputs(page), `${s.name}${part} 小さい入力欄`).toEqual([]);
        expect.soft(await findSmallTapTargets(page), `${s.name}${part} 小さいタップ先`).toEqual([]);
        if (part && s.name !== "filter" && s.name !== "edit-leave") expect.soft(await findBottomOverlap(page), `${s.name} 下の帯の重なり`).toBeNull();
      }
    });
  }
});
