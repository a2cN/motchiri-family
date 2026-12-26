import { expect, test, type Page, type TestInfo } from "@playwright/test";
import { findBottomOverlap, findHorizontalOverflow, findSmallTapTargets } from "./checks";
import { expectAuthState, login, loginWith } from "./auth-helpers";
import { FIXED_NOW, resetStock, seedStock, shotPath, stockHousehold, stockWho } from "./stock-helpers";

// 上側の安全域(stock-feedback part 1、30_architecture.md P1-4)。WebKit のエミュレーションは env(safe-area-inset-top) を返さないので、
// CSS 変数 --safe-top を 47px に差し替えて「配線」を確かめる。実機での見え方は人間の事後確認(50_implementation.md)。
// 差し替えた状態のスクリーンショット(safe-top-47-<画面>-scrolled.png)は fullPage で撮らず、一番下までスクロールした画面を撮る。

const SAFE = 47;
const SHOTS = "safe" as const; // 専用の世帯(stock-screens.spec.ts の shots と同時に触らない)

type Target = {
  name: string;
  /** 画面を開く。h1 が見えるまで待って返す */
  open: (page: Page, info: TestInfo) => Promise<void>;
  /** 上端の要素 */
  top: (page: Page) => ReturnType<Page["locator"]>;
};

const stockOpen = (url: string, h1: string) => async (page: Page, info: TestInfo) => {
  await page.clock.setFixedTime(FIXED_NOW);
  await loginWith(page, stockWho(info, 1, SHOTS));
  await page.goto(url);
  await expect(page.locator("h1")).toHaveText(h1);
};
const stockHeaderLink = (text: string) => (page: Page) => page.locator("header").getByRole("link", { name: text });

const targets: Target[] = [
  {
    name: "login",
    open: async (page) => {
      await page.goto("");
      await expectAuthState(page, "signed-out");
    },
    top: (page) => page.getByText("もっちりファミリー", { exact: true }).first(),
  },
  {
    name: "top",
    open: async (page) => {
      await login(page, "A1");
      await page.goto("");
      await expectAuthState(page, "ready");
    },
    top: (page) => page.locator("header h1"),
  },
  { name: "stock", open: stockOpen("stock/", "食材"), top: (page) => page.locator("h1") },
  { name: "check-in", open: stockOpen("stock/check-in/", "在庫に登録"), top: stockHeaderLink("もどる") },
  { name: "shopping-list", open: stockOpen("stock/shopping-list/", "買い物"), top: (page) => page.locator("h1") },
  { name: "shopping-memo", open: stockOpen("stock/shopping-memo/", "買い物メモ"), top: stockHeaderLink("もどる") },
];

const strip = (page: Page) => page.locator("[data-safe-top-strip]");
const stripRect = (page: Page) => strip(page).evaluate((el) => {
  const r = el.getBoundingClientRect();
  return { top: r.top, height: r.height, position: getComputedStyle(el).position, background: getComputedStyle(el).backgroundColor, bodyBackground: getComputedStyle(document.body).backgroundColor };
});
const topOf = async (loc: ReturnType<Page["locator"]>) => (await loc.boundingBox())!.y;
const override = (page: Page) => page.addStyleTag({ content: `:root { --safe-top: ${SAFE}px !important; }` });

test.describe.configure({ mode: "serial" });

for (const t of targets) {
  test(`安全域: ${t.name}`, async ({ page }, info) => {
    test.setTimeout(60_000);
    if (t.name !== "login" && t.name !== "top") {
      const household = stockHousehold(info, SHOTS);
      resetStock(household);
      seedStock(household);
    }
    await t.open(page, info);
    const top = t.top(page);
    await expect(top).toBeVisible();

    // (a) 差し替えなし: 帯の高さ 0(= 今までと同じ位置。差し替えたあとの動いた量で確かめる)
    expect((await stripRect(page)).height).toBe(0);
    const before = await topOf(top);

    // (b) --safe-top: 47px に差し替え
    await override(page);
    const rect = await stripRect(page);
    expect(rect.top).toBe(0);
    expect(rect.height).toBe(SAFE);
    expect(rect.position).toBe("fixed");
    expect(rect.background).toBe(rect.bodyBackground);
    const after = await topOf(top);
    expect(after).toBeGreaterThanOrEqual(SAFE);
    expect(after - before).toBeCloseTo(SAFE, 0);

    // (d) 差し替えたままの検査(はみ出し・小さいタップ先・下の帯の重なり)
    expect(await findHorizontalOverflow(page)).toBeNull();
    expect(await findSmallTapTargets(page)).toEqual([]);
    expect(await findBottomOverlap(page)).toBeNull(); // 一番下までスクロールもする

    // (c) 一番下までスクロールしても帯は動かない。スクリーンショットは画面(viewport)だけ
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await page.waitForTimeout(150);
    const scrolled = await stripRect(page);
    expect(scrolled.top).toBe(0);
    expect(scrolled.height).toBe(SAFE);
    await page.screenshot({ path: shotPath(info, `safe-top-47-${t.name}-scrolled`) });
  });
}

// iPad 横だけ: サイドバー(固定)の最初のリンクも 47px 以上下がる
test("安全域: サイドバー(iPad 横)", async ({ page }, info) => {
  test.skip(info.project.name !== "ipad-landscape", "サイドバーは iPad 横だけ");
  const household = stockHousehold(info, SHOTS);
  resetStock(household);
  seedStock(household);
  await stockOpen("stock/", "食材")(page, info);
  const link = page.locator("[data-stock-sidebar]").getByRole("link").first();
  await expect(link).toBeVisible();
  const before = await topOf(link);
  await override(page);
  const after = await topOf(link);
  expect(after).toBeGreaterThanOrEqual(SAFE);
  expect(after - before).toBeCloseTo(SAFE, 0);
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await page.screenshot({ path: shotPath(info, "safe-top-47-sidebar-scrolled") });
});
