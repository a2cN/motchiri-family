import { expect, test, type Page, type TestInfo } from "@playwright/test";
import { findBottomOverlap, findHorizontalOverflow, findSmallInputs, findSmallTapTargets } from "./checks";
import { addManual, checkbox, dbEntry, dbMemo, goOffline, goOnline, memoBox, rowOf, setDbMemo, wait } from "./shopping-helpers";
import { openShoppingList, resetMasters, resetShopping, seedShopping, seedStock, shotPath, stockHousehold, stockWho } from "./stock-helpers";
import { loginWith } from "./auth-helpers";

// stock-feedback part 2 の E2E(30_architecture.md P2-6): F2(入口のカードのメモ2行)・F5(拒まれたときの名前)・F7(エラーが出るまでの時間)・
// F8(送り直し)・自動保存の表示(docs/design/stock-feedback/)。service worker は既定の block のまま(通信の失敗は page.route で作る。
// 電波が無いと分かっている起動は stock-shopping-offline.spec.ts、service worker を許す文脈)。
// 世帯は FB-<project>(1人)。ファイルの中は順に流す。画像は E2E_SCREENSHOT_DIR/<プロジェクト名>/fb-<状態>.png(見える範囲)と fb-<状態>-scrolled.png。fullPage は使わない。
test.describe.configure({ mode: "serial" });
const SUITE = "feedback" as const;
const REST = "**/rest/v1";

test.beforeEach(async ({}, info) => {
  const household = stockHousehold(info, SUITE);
  resetMasters(household);
  resetShopping(household);
  seedStock(household);
  seedShopping(household, ["しょうゆ"]);
});

async function runChecks(page: Page) {
  expect(await findHorizontalOverflow(page)).toBeNull();
  expect(await findSmallInputs(page)).toEqual([]);
  expect(await findSmallTapTargets(page)).toEqual([]);
  expect(await findBottomOverlap(page)).toBeNull(); // 一番下までスクロールして測る
}

/** 見える範囲と、スクロールできるなら一番下までスクロールした見える範囲(-scrolled)を撮り、どちらでも検査する(R3-19) */
async function shoot(page: Page, info: TestInfo, name: string) {
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(400);
  await page.screenshot({ path: shotPath(info, `fb-${name}`) });
  await runChecks(page);
  const scrollable = await page.evaluate(() => document.documentElement.scrollHeight > window.innerHeight + 4);
  if (scrollable) {
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await page.waitForTimeout(300);
    await page.screenshot({ path: shotPath(info, `fb-${name}-scrolled`) });
    await runChecks(page);
  }
}

const isPhone = (info: TestInfo) => info.project.name === "iphone-portrait";

// ---- F2: 長いメモでも入口のカードは2行まで(スマホ) ----
const LONG_30 = Array.from({ length: 30 }, (_, i) => `${i + 1}行め: 週末の買い物のメモ(架空の文)`).join("\n");
const LONG_LINE = "あ".repeat(300);

for (const [label, body] of [["30行のメモ", LONG_30], ["空白の無い300字の1行", LONG_LINE]] as const) {
  test(`F2: ${label}でも、スマホの入口のカードは2行まで。品物が最初の画面に見える。iPad は横のメモの欄に全文`, async ({ page }, info) => {
    const household = stockHousehold(info, SUITE);
    setDbMemo(household, body);
    await openShoppingList(page, info, 1, SUITE);
    await expect(rowOf(page, "しょうゆ")).toBeVisible();
    if (isPhone(info)) {
      const entry = page.locator("[data-memo-entry-body]");
      await expect(entry).toBeVisible();
      const m = await entry.evaluate((el) => {
        const cs = getComputedStyle(el);
        return { display: cs.display, height: el.getBoundingClientRect().height, lineHeight: parseFloat(cs.lineHeight) };
      });
      expect(m.display).toBe("-webkit-box");
      expect(m.height).toBeLessThanOrEqual(m.lineHeight * 2 + 1);
      // 最初の品物が、下の帯(入力欄とタブ)に隠れず、画面の中に見える
      const stackTop = await page.evaluate(() => document.querySelector("[data-bottom-stack]")?.getBoundingClientRect().top ?? window.innerHeight);
      const rowBox = await rowOf(page, "しょうゆ").boundingBox();
      expect(rowBox).not.toBeNull();
      expect(rowBox!.y + rowBox!.height).toBeLessThanOrEqual(stackTop);
      await shoot(page, info, label === "30行のメモ" ? "long-memo" : "long-memo-line");
    } else {
      await expect(page.locator("[data-memo-entry-body]")).toBeHidden(); // 入口のカードは md 以上では出ない
      await expect(memoBox(page)).toHaveValue(body);
    }
  });
}

test("F2: メモの先頭が空行でも、スマホの入口のカードに本文が見える(stock-feedback の評価役 F5)", async ({ page }, info) => {
  test.skip(!isPhone(info), "入口のカードはスマホだけ");
  setDbMemo(stockHousehold(info, SUITE), "\n  \n\n牛乳は低脂肪");
  await openShoppingList(page, info, 1, SUITE);
  await expect(page.locator("[data-memo-entry-body]")).toHaveText("牛乳は低脂肪");
});

// ---- F5: 拒まれた送信の通知に、品物の名前が入る ----
async function rejectWrites(page: Page, table: string) {
  await page.route(`${REST}/${table}*`, (route) =>
    route.request().method() === "GET"
      ? route.continue()
      : route.fulfill({ status: 403, contentType: "application/json", body: JSON.stringify({ code: "42501", message: "denied", details: null, hint: null }) }),
  );
}
const toasts = (page: Page) => page.locator("[data-sonner-toast]");

test("F5: 手入力の追加が拒まれたら「豆腐を保存できませんでした」が1回(続けてチェックしても1回)。既存の行・メモも名前つき", async ({ page }, info) => {
  await openShoppingList(page, info, 1, SUITE);
  await expect(rowOf(page, "しょうゆ")).toBeVisible();
  await rejectWrites(page, "shopping_list");
  // 電波の無い間に追加してチェックする(同じ行への2つの変更が行列に並ぶ)→ 戻ると追加が拒まれ、後続の変更も取り下げられて、通知は1回
  await goOffline(page);
  await addManual(page, "豆腐");
  await checkbox(page, "豆腐").click();
  await goOnline(page);
  await expect(page.getByText("豆腐を保存できませんでした")).toHaveCount(1, wait);
  await page.waitForTimeout(1500);
  await expect(page.getByText("豆腐を保存できませんでした")).toHaveCount(1);
  expect(dbEntry(stockHousehold(info, SUITE), "豆腐")).toBeUndefined();
  // 既存の行(しょうゆ)
  await checkbox(page, "しょうゆ").click();
  await expect(page.getByText("しょうゆを保存できませんでした")).toHaveCount(1, wait);
  // 「を保存できませんでした」で始まる(名前が空の)通知は出ていない
  for (const text of await toasts(page).allTextContents()) expect(text).not.toMatch(/^を保存できませんでした/);
  await shoot(page, info, "save-failed");
});

test("F5: メモが拒まれたら「買い物メモを保存できませんでした」。自動保存の表示は消え、打った文は入力欄に残る(OD-stock-feedback-13)", async ({ page }, info) => {
  await openShoppingList(page, info, 1, SUITE);
  if (isPhone(info)) await page.goto("stock/shopping-memo/");
  await expect(memoBox(page)).toBeVisible();
  await rejectWrites(page, "shopping_tab");
  await memoBox(page).fill("拒まれるメモ");
  await expect(page.getByText("買い物メモを保存できませんでした")).toBeVisible(wait);
  await expect(page.locator("[data-memo-save]")).toHaveAttribute("data-memo-save", "none", wait); // 空のときは幅 0 なので :visible では探さない
  await expect(memoBox(page)).toHaveValue("拒まれるメモ");
  expect(dbMemo(stockHousehold(info, SUITE))).toBe("");
  // 拒まれなくなってから続きを打つと、全部が保存される
  await page.unrouteAll({ behavior: "ignoreErrors" });
  await memoBox(page).fill("拒まれるメモ、続き");
  await expect(note(page)).toHaveText("✓ 保存しました", wait);
  await expect.poll(() => dbMemo(stockHousehold(info, SUITE)), wait).toBe("拒まれるメモ、続き");
});

// 評価役 F3(rev 3): 既存の行を続けて変えて拒まれても、通知は1つ(AC-04)
test("F3: 既存の行(しょうゆ)のチェックを続けて3回押して拒まれても、通知は1つ", async ({ page }, info) => {
  await openShoppingList(page, info, 1, SUITE);
  await expect(rowOf(page, "しょうゆ")).toBeVisible();
  await rejectWrites(page, "shopping_list");
  const cb = checkbox(page, "しょうゆ");
  await cb.click();
  await cb.click();
  await cb.click();
  await expect(page.getByText("しょうゆを保存できませんでした")).toHaveCount(1, wait);
  await page.waitForTimeout(2000);
  await expect(toasts(page).filter({ hasText: "しょうゆを保存できませんでした" })).toHaveCount(1);
});

// 評価役 F2(rev 3): 電波も通信も正常なら、打ち続けても「まだ送っていない変更」は出ず、入力欄は動かない
test("F2(評価役): 通信が正常なまま3秒以上打ち続けても、「まだ送っていない変更」は出ず、入力欄の位置は変わらない", async ({ page }, info) => {
  test.setTimeout(60_000);
  await openMemo(page, info);
  // 位置はページの中の位置で測る(押すと入力欄が見える所までスクロールするので、押したあとを基準にする)
  const docTop = () => memoBox(page).evaluate((el) => el.getBoundingClientRect().top + window.scrollY);
  await memoBox(page).click();
  const top0 = await docTop(); // 保存の表示は、出ていないときも場所を取る(OD-stock-lists-07)
  await page.keyboard.type("あ", { delay: 0 });
  await expect(note(page)).not.toHaveAttribute("data-memo-save", "none");
  let moved = 0;
  for (let i = 0; i < 24; i++) {
    await page.keyboard.type("あ", { delay: 0 });
    await page.waitForTimeout(170); // 600ms 未満の間隔で打ち続ける(送る前の待ちが途切れない)
    const y = await docTop();
    if (Math.abs(y - top0) > 0.5) moved++;
    await expect(page.getByText(/まだ送っていない変更/)).toHaveCount(0);
  }
  expect(moved).toBe(0);
});

// ---- F7: エラーが出るまでの時間 ----
const FAIL_TABLES = "(shopping_list|shopping_tab|genre|location|unit|item|item_stock)";
for (const [name, url] of [["買い物リスト", "stock/shopping-list/"], ["買い物メモ", "stock/shopping-memo/"], ["在庫登録", "stock/check-in/"]] as const) {
  test(`F7: 通信が失敗したとき、${name}は3秒以内に「つながりませんでした」と「もう一度」が出る。もう一度で読み込める`, async ({ page }, info) => {
    await loginWith(page, stockWho(info, 1, SUITE)); // 世帯の確かめ(member)は通す
    await page.route(new RegExp(`/rest/v1/${FAIL_TABLES}(\\?|$)`), (route) => route.abort("failed"));
    const started = Date.now();
    await page.goto(url);
    await expect(page.getByText("つながりませんでした")).toBeVisible({ timeout: 8_000 });
    await expect(page.getByRole("button", { name: "もう一度" })).toBeVisible();
    const elapsed = Date.now() - started;
    test.info().annotations.push({ type: "F7", description: `${name}: ${elapsed}ms` });
    expect(elapsed).toBeLessThanOrEqual(3000);
    await page.unrouteAll({ behavior: "ignoreErrors" });
    // 通信が戻ると、約3秒後の自動の送り直しで画面が自分から読み直すことがある(負荷の高いとき、押す前にボタンが消える)。残っていれば押す
    await page
      .getByRole("button", { name: "もう一度" })
      .click({ timeout: 3_000 })
      .catch(() => undefined);
    await expect(page.getByText("つながりませんでした")).toHaveCount(0, wait);
    await expect(page.locator("h1")).toBeVisible();
  });
}

// ---- F4: 「もう一度」の手応え(OD-stock-feedback-14 A) ----
for (const [name, url] of [["買い物リスト", "stock/shopping-list/"], ["在庫", "stock/"]] as const) {
  test(`F4: ${name}で失敗が続くとき、「もう一度」を押すと押せない「読み込んでいます…」になり、最短0.5秒たって失敗のカードに戻る`, async ({ page }, info) => {
    await loginWith(page, stockWho(info, 1, SUITE));
    await page.route(new RegExp(`/rest/v1/${FAIL_TABLES}(\\?|$)`), (route) => route.abort("failed"));
    await page.goto(url);
    const card = page.getByRole("heading", { name: "つながりませんでした" });
    await expect(card).toBeVisible({ timeout: 8_000 });
    const pressed = page.getByRole("button", { name: "読み込んでいます…" });
    await page.getByRole("button", { name: "もう一度" }).click();
    const started = Date.now();
    await expect(pressed).toBeVisible();
    await expect(pressed).toBeDisabled();
    await expect(card).toBeVisible(); // カードは消えず、その場でボタンだけが替わる
    await page.screenshot({ path: shotPath(info, `fb-retry-pressed-${url === "stock/" ? "stock" : "shopping-list"}`) });
    await expect(page.getByRole("button", { name: "もう一度" })).toBeEnabled({ timeout: 5_000 });
    const held = Date.now() - started;
    test.info().annotations.push({ type: "F4", description: `${name}: ${held}ms` });
    expect(held).toBeGreaterThanOrEqual(450);
    await expect(card).toBeVisible();
    // 通信が戻れば、押して読み込める
    await page.unrouteAll({ behavior: "ignoreErrors" });
    await page
      .getByRole("button", { name: "もう一度" })
      .click({ timeout: 3_000 })
      .catch(() => undefined);
    await expect(card).toHaveCount(0, wait);
  });
}

// ---- F8: 通信の失敗のあと約3秒で送り直す ----
test("F8: チェックの送信が通信の失敗で落ちても、約3秒で送り直され、DB に届く(ボタンは要らない)", async ({ page }, info) => {
  const h = stockHousehold(info, SUITE);
  await openShoppingList(page, info, 1, SUITE);
  await expect(rowOf(page, "しょうゆ")).toBeVisible();
  await page.route(new RegExp(`/rest/v1/shopping_list(\\?|$)`), (route) => (route.request().method() === "GET" ? route.continue() : route.abort("failed")));
  // 送り直しまでの時間は、押した時刻から、書き込みが成功した応答をブラウザが受けた時刻までで測る(DB を見に行く間隔を含めない)。
  // 応答を先に待つ(DB を先に見ると、負荷の高いときは応答の知らせより先に DB の値が見え、時刻が取れない)
  const isWrite = (r: import("@playwright/test").Request) => r.method() !== "GET" && /\/rest\/v1\/shopping_list(\?|$)/.test(r.url());
  let failed = 0;
  page.on("requestfailed", (r) => {
    if (isWrite(r)) failed += 1;
  });
  const ok = page.waitForResponse((res) => isWrite(res.request()) && res.ok(), { timeout: 10_000 }).then(() => Date.now());
  const started = Date.now();
  await checkbox(page, "しょうゆ").click();
  await page.waitForTimeout(1000);
  await page.unrouteAll({ behavior: "ignoreErrors" });
  const okAt = await ok;
  await expect.poll(() => dbEntry(h, "しょうゆ")?.is_checked, { timeout: 8000 }).toBe(true);
  expect(failed).toBeGreaterThanOrEqual(1); // 1回めは本当に落ちた
  const elapsed = okAt - started;
  test.info().annotations.push({ type: "F8", description: `${elapsed}ms` });
  // 下限は見ない: 数え直しのきっかけ(通信の状態の変化など)があれば 3 秒を待たずに送るのが設計どおり(OD-stock-feedback-10 A)。
  // 続けて叩かないこと(3・6・12 秒と倍、30 秒を超えない)は単体(outbox.test.ts・store.test.ts)で確かめる
  expect(elapsed).toBeLessThanOrEqual(5000); // 約3秒(以前は約28秒)。負荷の高い全件の実行での遅れを見込む
  await expect(page.getByText("まだ送っていない変更")).toHaveCount(0, wait);
});

// ---- 自動保存の表示(文 B・位置は上・出し続ける) ----
async function openMemo(page: Page, info: TestInfo) {
  await openShoppingList(page, info, 1, SUITE);
  if (isPhone(info)) await page.goto("stock/shopping-memo/");
  await expect(memoBox(page)).toBeVisible();
}
const note = (page: Page) => page.locator("[data-memo-save]"); // 画面に1つだけ(空のときは幅 0)

test("自動保存の表示: 書く前は何も出ず、打つと「この端末に保存しました」→ 送れたら「保存しました」。電波が無いときは端末のまま", async ({ page }, info) => {
  const h = stockHousehold(info, SUITE);
  await openMemo(page, info);
  await expect(note(page)).toHaveAttribute("data-memo-save", "none");
  await memoBox(page).fill("牛乳は低脂肪\n玉ねぎ 3つ");
  await expect(note(page)).toHaveText("✓ 保存しました", wait);
  await expect.poll(() => dbMemo(h), wait).toBe("牛乳は低脂肪\n玉ねぎ 3つ");
  await shoot(page, info, "save-sent");

  // 電波が無い: 端末に保存した旨と、まだ送っていない変更が並ぶ
  await goOffline(page);
  await memoBox(page).fill("牛乳は低脂肪\n玉ねぎ 3つ\nティッシュ(箱)");
  await expect(note(page)).toHaveText("✓ この端末に保存しました");
  await expect(page.getByText(/まだ送っていない変更/).first()).toBeVisible();
  await shoot(page, info, "save-offline");
  expect(await dbMemo(h)).toBe("牛乳は低脂肪\n玉ねぎ 3つ");

  // 電波が戻る → 送れて「保存しました」
  await goOnline(page);
  await expect(note(page)).toHaveText("✓ 保存しました", wait);
  await expect.poll(() => dbMemo(h), wait).toBe("牛乳は低脂肪\n玉ねぎ 3つ\nティッシュ(箱)");
});

test("自動保存の表示: 電波はあるが送れないまま1秒を超えると、「まだ送っていない変更」と並んで「この端末に保存しました」", async ({ page }, info) => {
  await openMemo(page, info);
  await page.route(new RegExp(`/rest/v1/shopping_tab(\\?|$)`), (route) => (route.request().method() === "GET" ? route.continue() : route.abort("failed")));
  await memoBox(page).fill("送れないメモ");
  await expect(note(page)).toHaveText("✓ この端末に保存しました");
  await expect(page.getByText(/まだ送っていない変更/).first()).toBeVisible({ timeout: 4_000 });
  await shoot(page, info, "save-stuck");
  // 位置は入力欄の上
  const n = await note(page).boundingBox();
  const box = await memoBox(page).boundingBox();
  expect(n!.y + n!.height).toBeLessThanOrEqual(box!.y + 1);
});
