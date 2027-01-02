import { expect, test, type Page, type TestInfo } from "@playwright/test";
import { HEALTH_STAMPS } from "../src/modules/goals/template";
import { addMonths, monthName } from "../src/modules/goals/logic";
import { todayInJst } from "../src/modules/stock/dates";
import { loginWith } from "./auth-helpers";
import { findHorizontalOverflow, findSmallInputs, findSmallTapTargets } from "./checks";
import { sql } from "./db";
import { shotPath, stockHousehold, stockWho } from "./stock-helpers";

// がんばる(docs/features/point-calendar/spec.md、正典 docs/design/point-calendar/)。世帯は project ごと。
// 未来の日と今月の目標は DB が本当の時計で判定するので、時計は固定しない(データは今日から数えて作る)。
test.describe.configure({ mode: "default" });
const SUITE = "goals" as const;

const TODAY = todayInJst();
const NOW = TODAY.slice(0, 7);
const PREV = addMonths(NOW, -1);
const md = (day: string) => new RegExp(`^${Number(day.slice(5, 7))}/${Number(day.slice(8))}\\(`);

const household = (info: TestInfo) => stockHousehold(info, SUITE);
const userOf = (info: TestInfo, n: 1 | 2) => String(sql(`select id from auth.users where email = '${stockWho(info, n, SUITE).email}'`)[0].id);

type Seed = { name: string; who?: 1 | 2; target?: number; monthsAgo?: number; logs?: [day: string, stamp: number][] };
/** 健康のひな形を持つカレンダーを作る。logs の stamp は HEALTH_STAMPS の番号 */
function seedCalendar(info: TestInfo, { name, who = 1, target = 150, monthsAgo = 0, logs = [] }: Seed): string {
  const h = household(info);
  const owner = userOf(info, who);
  const id = crypto.randomUUID();
  const created = `${addMonths(NOW, -monthsAgo)}-01 12:00:00+09`;
  const stamps = HEALTH_STAMPS.map((s, i) => `('${h}', '${owner}', '${id}', '${s.emoji}', '${s.name}', ${s.points}, timestamptz '${created}' + ${i} * interval '1 second')`);
  sql(`do $$ begin
    insert into public.goal_calendar (id, household_id, owner_id, name, created_at) values ('${id}', '${h}', '${owner}', '${name}', timestamptz '${created}');
    insert into public.monthly_target (household_id, owner_id, calendar_id, month, points) values ('${h}', '${owner}', '${id}', '${addMonths(NOW, -monthsAgo)}-01', ${target});
    insert into public.stamp (household_id, owner_id, calendar_id, emoji, name, points, created_at) values ${stamps.join(",")};
    ${logs
      .map(
        ([day, stamp]) => `insert into public.stamp_log (household_id, owner_id, calendar_id, stamp_id, logged_on, points)
      select '${h}', '${owner}', '${id}', s.id, '${day}', 0 from public.stamp s where s.calendar_id = '${id}' and s.name = '${HEALTH_STAMPS[stamp].name}';`,
      )
      .join("\n")}
  end $$`);
  return id;
}
const [WALK, MUSCLE, RUN, , , GYM, SNACK] = [0, 1, 2, 3, 4, 5, 6];
const liveLogs = (id: string) => Number(sql(`select count(*) as n from public.stamp_log where calendar_id = '${id}' and deleted_at is null`)[0].n);

async function open(page: Page, info: TestInfo, who: 1 | 2 = 1) {
  await loginWith(page, stockWho(info, who, SUITE));
  await page.goto("goals/");
}
const isPhone = (page: Page) => page.viewportSize()!.width < 768;
const title = (page: Page, name: string) => expect(page.getByRole("heading", { level: 1 })).toContainText(name);
const panel = (page: Page) => page.getByRole("region", { name: "その日の記録" });
const cell = (page: Page, day: string) => page.getByRole("button", { name: md(day) });
const total = (page: Page) => page.getByTestId("total");
const stamp = (page: Page, name: string) => panel(page).getByRole("group", { name: /^(加点|減点)$/ }).getByRole("button", { name: new RegExp(`^${name.replace(/[()]/g, "\\$&")} [+−]`) });
const logRows = (page: Page) => panel(page).getByRole("list", { name: "この日の記録" }).getByRole("listitem");
const dialog = (page: Page) => page.getByRole("dialog", { name: "今月の目標に届きました!" });
async function openDay(page: Page, day = TODAY) {
  await cell(page, day).click();
  await expect(panel(page)).toBeVisible();
}
async function closeDay(page: Page) {
  if (isPhone(page)) await page.getByRole("button", { name: "閉じる", exact: true }).click();
}
async function checkScreen(page: Page) {
  expect(await findHorizontalOverflow(page)).toBeNull();
  expect(await findSmallTapTargets(page)).toEqual([]);
  expect(await findSmallInputs(page)).toEqual([]);
}
/** 一番下まで送った範囲でも、はみ出しと小さいタップ先が無い */
async function checkScrolled(page: Page, info: TestInfo, name: string) {
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await checkScreen(page);
  await page.screenshot({ path: shotPath(info, name) });
  await page.evaluate(() => window.scrollTo(0, 0));
}
async function openMenu(page: Page, item: "カレンダーの設定" | "過去のカレンダー") {
  await page.getByRole("button", { name: "その他" }).click();
  await page.getByRole("menuitem", { name: item }).click();
}

test.beforeEach(({}, info) => {
  sql(`delete from public.goal_calendar where household_id = '${household(info)}'`);
});

test("トップから開き、ひな形と空のカレンダーを作る(AC-01・02・03・18)", async ({ page }, info) => {
  await loginWith(page, stockWho(info, 1, SUITE));
  await page.getByRole("link", { name: "がんばる" }).click();
  await expect(page.getByRole("heading", { name: "カレンダーを作りましょう" })).toBeVisible();
  await checkScreen(page);
  await page.screenshot({ path: shotPath(info, "goals-empty") });
  await page.getByRole("link", { name: "カレンダーを作る" }).click();
  await page.getByRole("button", { name: "カレンダーを作る" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "名前を入れてください" })).toBeVisible();
  await page.getByLabel("名前").fill("健康");
  await expect(page.getByLabel("月の目標")).toHaveValue("150");
  await checkScreen(page);
  await page.screenshot({ path: shotPath(info, "goals-new") });
  await checkScrolled(page, info, "goals-new-scrolled");
  await page.getByRole("button", { name: "カレンダーを作る" }).click();
  await title(page, "健康");
  await expect(page.getByText("/ 150点")).toBeVisible();
  const h = household(info);
  expect(sql(`select name, points from public.stamp where household_id = '${h}' order by created_at`)).toEqual(HEALTH_STAMPS.map((s) => ({ name: s.name, points: s.points })));

  await openDay(page);
  await stamp(page, "ジム").click();
  await expect(logRows(page)).toHaveCount(1);
  await closeDay(page);

  // 2つめ(空)。記録と目標は混ざらない
  if (page.viewportSize()!.width >= 1024) await page.getByRole("navigation", { name: "カレンダー" }).getByRole("link", { name: "新しいカレンダー" }).click();
  else {
    await page.getByRole("button", { name: /カレンダーを切り替える/ }).click();
    await page.getByRole("link", { name: "新しいカレンダー" }).click();
  }
  await page.getByLabel("名前").fill("読書");
  await page.getByRole("button", { name: "空", exact: true }).click();
  await page.getByLabel("月の目標").fill("10000");
  await page.getByRole("button", { name: "カレンダーを作る" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "1〜9999" })).toBeVisible();
  await page.getByLabel("月の目標").fill("40");
  await page.getByRole("button", { name: "カレンダーを作る" }).click();
  await title(page, "読書");
  await expect(total(page)).toHaveText("0");
  await expect(page.getByText("/ 40点")).toBeVisible();
  // 開き直すと、前回見たカレンダー
  await page.reload();
  await title(page, "読書");
});

test("押す・消す・戻す・メモ。未来の日は押せない(AC-06・07・22)", async ({ page }, info) => {
  const id = seedCalendar(info, { name: "健康" });
  await open(page, info);
  await title(page, "健康");
  const tomorrow = new Date(Date.parse(`${TODAY}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
  if (tomorrow.startsWith(NOW)) await expect(cell(page, tomorrow)).toBeDisabled();
  await expect(page.getByRole("button", { name: "次の月" })).toBeDisabled();
  await openDay(page);
  await expect(panel(page).getByRole("button", { name: "次の日" })).toBeDisabled();
  await stamp(page, "ウォーキング").click();
  await stamp(page, "ウォーキング").click();
  await expect(logRows(page)).toHaveCount(2);
  await expect(page.getByTestId("day-total")).toHaveText("+10点");
  await expect.poll(() => liveLogs(id)).toBe(2);
  await checkScreen(page);
  await page.screenshot({ path: shotPath(info, "goals-day") });

  await logRows(page).first().getByRole("button").click();
  await page.getByLabel("メモ").fill("川沿いを5km");
  await page.getByLabel("メモ").press("Enter");
  await expect.poll(() => sql(`select memo from public.stamp_log where calendar_id = '${id}' and memo <> ''`)).toEqual([{ memo: "川沿いを5km" }]);
  await page.screenshot({ path: shotPath(info, "goals-memo") });
  await page.getByRole("button", { name: "この記録を消す" }).click();
  await expect(logRows(page)).toHaveCount(1);
  await page.getByRole("button", { name: "元に戻す" }).click();
  await expect(logRows(page)).toHaveCount(2);
  await expect(panel(page)).toBeVisible();
  await expect.poll(() => liveLogs(id)).toBe(2);
  await closeDay(page);
  await expect(total(page)).toHaveText("10");
  await expect(cell(page, TODAY)).toHaveAccessibleName(/2件 \+10点/);
});

test("マイナスはそのまま。減点は粒なし、動きを減らす(AC-11・20)", async ({ page }, info) => {
  seedCalendar(info, { name: "健康" });
  await open(page, info);
  await openDay(page);
  await stamp(page, "飲みすぎ").click();
  await expect(page.locator("[data-fx]")).toHaveCount(1);
  await expect(page.locator("[data-fx] .goal-fx-dot")).toHaveCount(0);
  await expect(page.locator("[data-fx]")).toHaveCount(0);
  await stamp(page, "ウォーキング").click();
  await expect(page.locator("[data-fx] .goal-fx-dot")).toHaveCount(8);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await stamp(page, "ウォーキング").click();
  const last = page.locator("[data-fx]").last();
  await expect(last.locator(".goal-fx-dot").first()).toBeHidden();
  await expect(last.locator(".goal-fx-stamp")).toHaveCSS("animation-name", "goal-still");
  await closeDay(page);
  await expect(total(page)).toHaveText("−90");
});

test("お祝いは今月初めて届いた1回。目標を下げただけでは出さない(AC-15・23)", async ({ page }, info) => {
  const id = seedCalendar(info, { name: "健康", target: 200, logs: [[TODAY, GYM]] });
  await open(page, info);
  await expect(total(page)).toHaveText("25");
  await openMenu(page, "カレンダーの設定");
  await page.getByLabel("今月の目標").fill("20");
  await page.getByLabel("今月の目標").blur();
  await expect.poll(() => sql(`select points from public.monthly_target where calendar_id = '${id}'`)).toEqual([{ points: 20 }]);
  await page.getByRole("link", { name: "健康" }).first().click();
  await expect(page.getByTestId("state")).toHaveText("達成中!");
  await expect(dialog(page)).toHaveCount(0);
  await openDay(page);
  await stamp(page, "ウォーキング").click();
  await expect(dialog(page)).toBeVisible();
  await expect(dialog(page)).toContainText("30点 / 20点");
  await page.screenshot({ path: shotPath(info, "goals-party") });
  await dialog(page).getByRole("button", { name: "閉じる" }).click();
  await expect(dialog(page)).toHaveCount(0);
  await expect(panel(page)).toBeVisible();
  // 下がってから戻っても出さない
  await stamp(page, "家系ラーメン").click();
  await stamp(page, "ジム").click();
  await expect(logRows(page)).toHaveCount(4);
  await page.waitForTimeout(800);
  await expect(dialog(page)).toHaveCount(0);
});

test("終わった月の結果が変わると知らせ、閉じるまで残る(AC-13・14・21)", async ({ page }, info) => {
  const id = seedCalendar(info, { name: "健康", target: 15, monthsAgo: 2, logs: [[`${addMonths(NOW, -2)}-05`, RUN], [`${PREV}-10`, RUN]] });
  await open(page, info);
  await expect(page.getByText("連続達成 2カ月")).toBeVisible();
  await page.getByRole("button", { name: "前の月" }).click();
  await expect(page.getByTestId("state")).toHaveText("達成");
  await openDay(page, `${PREV}-10`);
  await logRows(page).first().getByRole("button").click();
  await page.getByRole("button", { name: "この記録を消す" }).click();
  const notice = page.getByRole("status").filter({ hasText: "変わりました" });
  await expect(notice).toContainText(`${monthName(PREV, NOW)}が未達成に変わりました`);
  await expect(notice).toContainText("連続達成 2カ月 → 0カ月");
  // 面をスクロールしていても、知らせは見える
  await expect(notice).toBeInViewport();
  await page.screenshot({ path: shotPath(info, "goals-notice") });
  await page.waitForTimeout(7000);
  await expect(notice).toBeVisible();
  await notice.getByRole("button", { name: "知らせを閉じる" }).click();
  await expect(notice).toHaveCount(0);
  await stamp(page, "ランニング").click();
  await expect(notice).toContainText(`${monthName(PREV, NOW)}が達成に変わりました`);
  // 消した行が画面から無くなったあとの「元に戻す」でも、知らせが直る
  await logRows(page).first().getByRole("button").click();
  await page.getByRole("button", { name: "この記録を消す" }).click();
  await expect(notice).toContainText(`${monthName(PREV, NOW)}が未達成に変わりました`);
  await page.getByRole("button", { name: "元に戻す" }).click();
  await expect(notice).toContainText(`${monthName(PREV, NOW)}が達成に変わりました`);
  await expect(dialog(page)).toHaveCount(0);
  await expect.poll(() => liveLogs(id)).toBe(2);
});

test("スタンプを変えても過去の点は変わらず、消しても記録は残る(AC-08・09・10・22)", async ({ page }, info) => {
  const id = seedCalendar(info, { name: "健康", logs: [[TODAY, WALK]] });
  await open(page, info);
  await openMenu(page, "カレンダーの設定");
  await expect(page.getByLabel("名前")).toHaveValue("健康");
  await checkScreen(page);
  await page.screenshot({ path: shotPath(info, "goals-settings"), fullPage: true });
  await checkScrolled(page, info, "goals-settings-scrolled");
  await page.getByRole("link", { name: /ウォーキング/ }).click();
  await page.getByLabel("名前").fill("散歩");
  await page.getByRole("button", { name: "🛌", exact: true }).click();
  await page.getByLabel("点の大きさ").fill("101");
  await page.getByRole("button", { name: "保存する" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "1〜100" })).toBeVisible();
  await page.getByLabel("点の大きさ").fill("50");
  await checkScreen(page);
  await page.screenshot({ path: shotPath(info, "goals-stamp"), fullPage: true });
  await checkScrolled(page, info, "goals-stamp-scrolled");
  await page.getByRole("button", { name: "保存する" }).click();
  await page.getByRole("link", { name: /散歩/ }).click();
  await page.getByRole("button", { name: "このスタンプを削除" }).click();
  await expect(page.getByRole("link", { name: /散歩/ })).toHaveCount(0);
  await page.getByRole("button", { name: "元に戻す" }).click();
  await page.getByRole("link", { name: /散歩/ }).click();
  await page.getByRole("button", { name: "このスタンプを削除" }).click();
  await expect(page.getByRole("link", { name: /散歩/ })).toHaveCount(0);
  await page.getByRole("link", { name: "健康" }).first().click();
  await expect(total(page)).toHaveText("5");
  await openDay(page);
  await expect(logRows(page)).toContainText("散歩");
  await expect(logRows(page)).toContainText("🛌");
  await expect(logRows(page)).toContainText("+5");
  await expect(stamp(page, "散歩")).toHaveCount(0);
  expect(liveLogs(id)).toBe(1);
});

test("もう一人は見るだけ(AC-04)", async ({ page }, info) => {
  seedCalendar(info, { name: "早起き", logs: [[TODAY, WALK]] });
  await open(page, info, 2);
  await expect(page.getByRole("heading", { name: "カレンダーを作りましょう" })).toBeVisible();
  await page.getByRole("button", { name: /早起き/ }).first().click();
  await title(page, "早起き");
  await expect(page.getByText("家族のカレンダー").first()).toBeVisible();
  await expect(page.getByRole("button", { name: "その他" })).toHaveCount(0);
  await openDay(page);
  await expect(logRows(page)).toContainText("ウォーキング");
  await expect(logRows(page).getByRole("button")).toHaveCount(0);
  await expect(panel(page).getByRole("button", { name: /ジム/ })).toHaveCount(0);
  await checkScreen(page);
  await page.screenshot({ path: shotPath(info, "goals-family") });
  await page.goto("goals/?v=set");
  await expect(page.getByLabel("名前")).toHaveCount(0);
});

test("しまう・戻す・削除(AC-16)", async ({ page }, info) => {
  const id = seedCalendar(info, { name: "健康", logs: [[TODAY, WALK]] });
  await open(page, info);
  await openMenu(page, "カレンダーの設定");
  await page.getByRole("button", { name: "しまう" }).click();
  await expect(page.getByRole("heading", { name: "カレンダーを作りましょう" })).toBeVisible();
  await page.getByRole("button", { name: "元に戻す" }).click();
  await title(page, "健康");
  await openMenu(page, "カレンダーの設定");
  await page.getByRole("button", { name: "しまう" }).click();
  await page.goto("goals/?v=past");
  await expect(page.getByText("記録 1件")).toBeVisible();
  await checkScreen(page);
  await page.screenshot({ path: shotPath(info, "goals-past") });
  await checkScrolled(page, info, "goals-past-scrolled");
  await page.getByRole("button", { name: "戻す" }).click();
  await expect(page.getByText("過去のカレンダーはありません。")).toBeVisible();
  await page.goto("goals/");
  await expect(total(page)).toHaveText("5");
  await openMenu(page, "カレンダーの設定");
  await page.getByRole("button", { name: "このカレンダーを削除" }).click();
  await expect(page.getByRole("alertdialog")).toContainText("記録 1件も消え");
  await page.screenshot({ path: shotPath(info, "goals-delete") });
  await page.getByRole("button", { name: "削除する" }).click();
  await expect(page.getByRole("heading", { name: "カレンダーを作りましょう" })).toBeVisible();
  await expect.poll(() => liveLogs(id)).toBe(0);
});

test("多い日の省き方と、画面の見た目(AC-17・19)", async ({ page }, info) => {
  const day = (m: string, d: number) => `${m}-${String(d).padStart(2, "0")}`;
  seedCalendar(info, {
    name: "健康", monthsAgo: 2,
    logs: [
      ...([[1, WALK], [2, RUN], [3, MUSCLE], [4, SNACK], [5, GYM], [8, SNACK], [11, RUN]] as const).map(([d, s]) => [day(PREV, d), s] as [string, number]),
      ...[WALK, MUSCLE, RUN, SNACK, SNACK, WALK, GYM].map((s) => [day(PREV, 16), s] as [string, number]),
      [TODAY, SNACK],
    ],
  });
  await open(page, info);
  await checkScreen(page);
  await page.screenshot({ path: shotPath(info, "goals-month-now") });
  await page.getByRole("button", { name: "前の月" }).click();
  // iPad 縦は7件以上で5つと「+残り」、ほかは5件以上で3つと「+残り」
  const wide = info.project.name === "ipad-portrait";
  await expect(cell(page, day(PREV, 16))).toContainText(wide ? "+2" : "+4");
  await expect(cell(page, day(PREV, 16)).locator("[data-pic]")).toHaveCount(wide ? 5 : 3);
  await openDay(page, day(PREV, 16));
  await checkScreen(page);
  await closeDay(page);
  await page.screenshot({ path: shotPath(info, "goals-month") });
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await page.screenshot({ path: shotPath(info, "goals-month-scrolled") });
  await checkScreen(page);
  if (page.viewportSize()!.width < 1024) {
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.getByRole("button", { name: /カレンダーを切り替える/ }).click();
    await expect(page.getByRole("dialog", { name: "カレンダー" })).toBeVisible();
    await checkScreen(page);
    await page.screenshot({ path: shotPath(info, "goals-switch") });
    await page.getByRole("button", { name: "閉じる", exact: true }).click();
  }
  await page.evaluate(() => (document.documentElement.dataset.theme = "dark"));
  await page.screenshot({ path: shotPath(info, "goals-month-dark") });
});

test("読み込みの遅いときに続けて押しても、取りこぼさない。保存中に消しても戻らない(AC-14・22)", async ({ page }, info) => {
  const id = seedCalendar(info, { name: "健康", target: 50, monthsAgo: 1, logs: [[`${PREV}-10`, RUN]] });
  await open(page, info);
  await expect(page.getByText("連続達成 0カ月")).toBeVisible();
  // 前の月の記録の読み込みと、記録の保存を遅らせる
  await page.route("**/rest/v1/stamp_log**", async (route) => {
    // 消す・戻す(PATCH)は遅らせない(足す要求より先に届きうる形にする)
    if (route.request().method() !== "PATCH") await new Promise((r) => setTimeout(r, 1500));
    await route.continue();
  });
  await page.getByRole("button", { name: "前の月" }).click();
  await openDay(page, `${PREV}-10`);
  // 15 + 25 = 40 はまだ未達成。2回目の +15 で届く
  await stamp(page, "ジム").click();
  await stamp(page, "ランニング").click();
  await expect(logRows(page)).toHaveCount(3);
  await expect(page.getByRole("status").filter({ hasText: "達成に変わりました" })).toBeVisible();
  // 保存が届く前に消す
  await stamp(page, "ウォーキング").click();
  await expect(logRows(page)).toHaveCount(4);
  await logRows(page).last().getByRole("button").click();
  await page.getByRole("button", { name: "この記録を消す" }).click();
  await expect(logRows(page)).toHaveCount(3);
  await page.waitForTimeout(4000);
  expect(liveLogs(id)).toBe(3);
  await expect(logRows(page)).toHaveCount(3);
});
