import { expect, test, type Page, type TestInfo } from "@playwright/test";
import { findBottomOverlap, findHorizontalOverflow, findSmallTapTargets } from "./checks";
import { loginWith } from "./auth-helpers";
import { FIXED_NOW, SEED_ITEMS, resetShopping, resetStock, seedShopping, seedStock, seedSupplies, shotPath, stockHousehold, stockWho } from "./stock-helpers";

// stock-layout: 左右の余白(OD-stock-layout-01)、下のタブと画面の角(02)、買い物リストの入力欄(03)、揃ってから出す(04)。
// WebKit のエミュレーションは安全域とキーボードを再現しないので、CSS 変数と visualViewport の値を差し替えて「配線」を確かめる。実機は人間の事後確認。
const SUITE = "layout" as const;
const isPhone = (i: TestInfo) => i.project.name === "iphone-portrait";
const isLandscape = (i: TestInfo) => i.project.name === "ipad-landscape";
const LOADS = /\/rest\/v1\/(item|item_stock|genre|location|unit)\?/;

// 同じ世帯を使うので並べて流さない。1件落ちても残りは続ける
test.describe.configure({ mode: "default" });
test.beforeEach(async ({ page }, info) => {
  const h = stockHousehold(info, SUITE);
  resetStock(h);
  resetShopping(h);
  seedStock(h);
  seedSupplies(h);
  seedShopping(h, SEED_ITEMS.map((i) => i.name)); // 買い物リストを、画面より長くする
  await page.clock.setFixedTime(FIXED_NOW);
  await loginWith(page, stockWho(info, 1, SUITE));
});

async function open(page: Page, url: string, h1: string) {
  await page.goto(url);
  await expect(page.locator("h1")).toHaveText(h1);
}
const style = (page: Page, css: string) => page.addStyleTag({ content: css });
/** 倉庫の読み込みを、返した関数を呼ぶまで止める */
async function holdLoads(page: Page): Promise<() => void> {
  let release = () => {};
  const gate = new Promise<void>((r) => (release = r));
  await page.route(LOADS, async (route) => {
    await gate;
    await route.continue().catch(() => {});
  });
  return release;
}

test("余白: 本文の左右は、スマホ 16〜20px。iPad の買い物は 36px。横にはみ出さない(正典 ui-refresh)", async ({ page }, info) => {
  const phone = isPhone(info);
  for (const [url, h1, sel, want] of [
    ["", "もっちりファミリー", "main", 16],
    ["stock/", "食材", "[data-surface] > .relative", 20],
    ["stock/shopping-list/", "買い物", "[data-surface] > .relative", phone ? 20 : 36],
    ["stock/item-new/", "品物の登録", "[data-surface] > .relative", 16],
  ] as const) {
    await open(page, url, h1);
    await expect(page.locator("header")).toBeAttached(); // トップの h1 は「確かめ中」の画面と同じ文字なので、ヘッダーで本物の画面を待つ
    const p = await page.locator(sel).first().evaluate((el) => [getComputedStyle(el).paddingLeft, getComputedStyle(el).paddingRight]);
    expect(p, url).toEqual([`${want}px`, `${want}px`]);
    expect(await findHorizontalOverflow(page)).toBeNull();
  }
});

test("タブ: 下の安全域が 0 でも、文字が画面の角の丸み(半径 55px)にかからない。34px あればその分だけ空ける", async ({ page }, info) => {
  test.skip(!isPhone(info), "角の丸い端末の下のタブ");
  await open(page, "stock/shopping-list/", "買い物");
  const label = page.locator("[data-bottom-stack] nav a span").filter({ hasText: "買い物" }).last();
  const clearance = () =>
    label.evaluate((el) => {
      const r = el.getBoundingClientRect();
      const R = 55;
      const dx = R - (window.innerWidth - r.right);
      const dy = R - (window.innerHeight - r.bottom);
      return dx <= 0 || dy <= 0 ? R : R - Math.hypot(dx, dy); // 0 以上なら、角の弧の内側
    });
  expect(await clearance()).toBeGreaterThanOrEqual(4);
  await style(page, ":root { --safe-bottom: 34px !important; }");
  const nav = page.locator("[data-bottom-stack] nav");
  await expect.poll(() => nav.evaluate((el) => getComputedStyle(el).paddingBottom)).toBe("34px");
  expect(await findSmallTapTargets(page)).toEqual([]);
  expect(await findBottomOverlap(page)).toBeNull();
});

test("入力欄: スマホは見出しとタブの下。スクロールしても上に残り、候補は一覧を動かさずに重なる", async ({ page }, info) => {
  test.skip(!isPhone(info), "iPad はカードの一番上のまま");
  await open(page, "stock/shopping-list/", "買い物");
  await style(page, ":root { --safe-top: 47px !important; }");
  const input = page.locator('input[id^="shopping-add-"]:visible');
  const y = async (l: ReturnType<Page["locator"]>) => (await l.boundingBox())!.y;
  const h1 = page.locator("h1");
  expect(await y(input)).toBeGreaterThan(await y(h1));
  expect((await y(input)) - (await y(h1))).toBeLessThan(140);
  await page.screenshot({ path: shotPath(info, "ly-input-idle") });

  const memo = page.getByRole("link", { name: /買い物メモ/ });
  const before = await y(memo);
  await input.fill("ヨ");
  await expect(page.getByRole("group", { name: "品物名の候補" }).filter({ visible: true })).toBeVisible();
  expect(await y(memo)).toBe(before);
  await page.screenshot({ path: shotPath(info, "ly-input-typing") });

  await page.evaluate(() => window.scrollTo(0, 260));
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(200);
  const stuck = await y(input);
  expect(stuck).toBeGreaterThanOrEqual(47);
  expect(stuck).toBeLessThan(47 + 24);
  await page.screenshot({ path: shotPath(info, "ly-input-scrolled") });

  // キーボードで見える範囲がずれたとき(visualViewport.offsetTop)も、見える範囲の上に付いてくる。フォーカスが外れたら 0 に戻す
  await page.evaluate(() => {
    Object.defineProperty(window.visualViewport!, "offsetTop", { configurable: true, get: () => 100 });
    window.visualViewport!.dispatchEvent(new Event("scroll"));
  });
  await expect.poll(async () => Math.round((await y(input)) - stuck)).toBe(100);
  await input.blur();
  await expect.poll(async () => Math.round((await y(input)) - stuck)).toBe(0);
});

test("入力欄を打った直後に、画面の下端の行を押しても空振りしない(指を離すまでタブを戻さない)", async ({ page }, info) => {
  test.skip(!isPhone(info), "下のタブとの重なりはスマホで起きる");
  await open(page, "stock/shopping-list/", "買い物");
  await page.locator('input[id^="shopping-add-"]:visible').focus();
  await expect(page.locator("[data-bottom-stack]")).toHaveCount(0);
  const name = (await page.locator("[data-entry-name]").nth(8).innerText()).trim();
  const box = page.getByRole("checkbox", { name }); // チェックすると一番下へ動くので、名前で追う
  // 行を、タブが戻ると隠れる高さ(下端から 40px)に置く
  await box.evaluate((el) => {
    const r = el.getBoundingClientRect();
    window.scrollBy(0, r.top + r.height / 2 - (window.innerHeight - 40));
  });
  const b = (await box.boundingBox())!;
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(150); // 指を置いている時間
  await page.mouse.up();
  await expect(box).toBeChecked();
  await expect(page.locator("[data-bottom-stack] nav")).toBeVisible();
});

test("待ち方: トップから倉庫を開くと、揃うまでトップのまま。揃ったら見出し・帯・一覧が同時に出る", async ({ page }, info) => {
  const release = await holdLoads(page);
  // 描画のたびに、見出しが倉庫なのに一覧が無い瞬間があったかを記録する
  await page.evaluate(() => {
    const w = window as unknown as { __partial: number };
    w.__partial = 0;
    new MutationObserver(() => {
      const h = document.querySelector("h1")?.textContent;
      if (h === "食材" && !document.body.textContent?.includes("牛乳")) w.__partial += 1;
    }).observe(document.body, { subtree: true, childList: true });
  });
  await page.getByRole("link", { name: "もっちり倉庫" }).click();
  await page.waitForTimeout(400);
  await expect(page.locator("h1")).toHaveText("もっちりファミリー");
  release();
  await expect(page.locator("h1")).toHaveText("食材");
  await expect(page.getByText("牛乳").first()).toBeVisible();
  expect(await page.evaluate(() => (window as unknown as { __partial: number }).__partial)).toBe(0);
  void info;
});

test("待ち方: 1秒を超えたら、見出し・帯・場所を取った形を出す。揃っても見出し・帯は動かない", async ({ page }, info) => {
  const release = await holdLoads(page);
  await page.getByRole("link", { name: "もっちり倉庫" }).click();
  await expect(page.locator("h1")).toHaveText("食材", { timeout: 3000 });
  await expect(page.locator("[data-skeleton]")).toBeVisible();
  await expect(page.getByText("読み込んでいます…")).toBeVisible();
  await page.screenshot({ path: shotPath(info, "ly-wait-skeleton") });
  const boxes = () =>
    page.evaluate(() => ["h1", "header", "[data-bottom-stack]"].map((s) => {
      const r = document.querySelector(s)?.getBoundingClientRect();
      return r ? [r.x, r.y, r.width, r.height] : null;
    }));
  const before = await boxes();
  if (!isLandscape(info)) expect(before[2]).not.toBeNull();
  release();
  await expect(page.getByText("牛乳").first()).toBeVisible();
  await expect(page.locator("[data-skeleton]")).toHaveCount(0);
  expect(await boxes()).toEqual(before);
});

test("待ち方: 倉庫を直接開くと、揃うまで「確かめ中」の画面のまま", async ({ page }) => {
  const release = await holdLoads(page);
  await page.goto("stock/");
  await expect(page.locator("[data-auth-state=ready]")).toBeAttached();
  await page.waitForTimeout(200);
  await expect(page.locator("h1")).toHaveText("もっちりファミリー");
  release();
  await expect(page.locator("h1")).toHaveText("食材");
  await expect(page.getByText("牛乳").first()).toBeVisible();
});
