import { expect, type BrowserContextOptions, type Page, type TestInfo } from "@playwright/test";
import { sql } from "./db";

// 買い物リストのオフライン・同期の spec(stock-shopping-offline.spec.ts、stock-shopping-sync.spec.ts)の共通部品。

export const wait = { timeout: 10_000 };

const exactly = (s: string) => new RegExp(`^${s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`);
export const rowOf = (page: Page, name: string) => page.locator("li[data-entry]").filter({ has: page.locator("[data-entry-name]", { hasText: exactly(name) }) });
/** 画面に出ている品物の名前(上から) */
export const rowNames = (page: Page) => page.locator("[data-entry-name]").allInnerTexts();
/** 「×1」を押して開く。いつもの・減ったものを足した直後(0.6 秒)と、開いて画面が送られた直後(0.35 秒)は反応しないので、過ぎるまで待つ */
export async function openRow(page: Page, name: string) {
  const button = rowOf(page, name).getByRole("button", { name: `${name}の個数` });
  await button.waitFor();
  await page.waitForTimeout(650);
  await button.click();
  await expect(button).toHaveAttribute("aria-expanded", "true");
  await page.waitForTimeout(450);
}
/** スワイプしない消し方: 「×1」を押して開き、「消す」。行が詰まった直後(0.35 秒)は次の行が反応しないので、過ぎるまで待つ */
export async function removeRow(page: Page, name: string) {
  await openRow(page, name);
  await rowOf(page, name).getByRole("button", { name: `${name}を消す` }).click();
  await expect(rowOf(page, name)).toHaveCount(0);
  await page.waitForTimeout(400);
}
/** 右上の ⋯ → 項目 */
export async function chooseMenu(page: Page, item: string | RegExp) {
  await page.getByRole("button", { name: "このリストの操作" }).click();
  await page.getByRole("menuitem", { name: item }).click();
}
export const tabChip = (page: Page, name: string) => page.getByRole("group", { name: "買い物リストを選ぶ" }).getByRole("button", { name });
export const checkbox = (page: Page, name: string) => rowOf(page, name).getByRole("checkbox");
export const memoBox = (page: Page) => page.getByRole("textbox", { name: "買い物メモ" }).filter({ visible: true });
/** 行を右から左へ、行の幅の ratio だけ動かす(負なら左から右)。release = false なら押したまま */
export async function swipe(page: Page, name: string, ratio: number, release = true, dy = 0) {
  await rowOf(page, name).evaluate((el) => el.scrollIntoView({ block: "center" }));
  const b = (await rowOf(page, name).boundingBox())!;
  const x = b.x + b.width - 110; // 個数・つまみのボタンの左
  const y = b.y + b.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x - b.width * ratio, y + dy, { steps: 12 });
  if (release) await page.mouse.up();
}
/** つまみを押し続けて持ち上がるまで(0.25 秒) */
export const HOLD_MS = 350;
/** つまみをつかんで、target の行の中央を越えた所まで動かす */
export async function dragTo(page: Page, name: string, target: string, release = true) {
  await rowOf(page, name).evaluate((el) => el.scrollIntoView({ block: "center" })); // 下のタブの裏に隠れた行はつかめない
  const from = (await rowOf(page, name).getByRole("button", { name: `${name}を並べ替える` }).boundingBox())!;
  const to = (await rowOf(page, target).boundingBox())!;
  const down = to.y > from.y;
  await page.mouse.move(from.x + 22, from.y + 22);
  await page.mouse.down();
  await page.waitForTimeout(HOLD_MS);
  await page.mouse.move(from.x + 22, to.y + to.height * (down ? 0.9 : 0.1), { steps: 12 });
  if (release) await page.mouse.up();
}

const addInput = (page: Page) => page.locator('input[id^="shopping-add-"]:visible');
const addButton = (page: Page) => page.locator('form:has(input[id^="shopping-add-"]:visible)').getByRole("button", { name: "追加" });

export async function addManual(page: Page, name: string) {
  await addInput(page).fill(name);
  await addButton(page).click();
  // 欄を外す(外れると下のタブが戻って帯がずれる。そのまま次の行を押すと、押した指がボタンから外れる。part 1 の注記 5)
  await addInput(page).blur();
}

/** メモを書く。スマホはメモの画面へ移って書き、買い物リストへ戻る。iPad はそのまま書く */
export async function writeMemo(page: Page, info: TestInfo, text: string) {
  const separate = info.project.name === "iphone-portrait";
  if (separate) {
    await page.waitForTimeout(400); // 名前のカードが閉じた直後は反応しない
    await page.getByRole("link", { name: /買い物メモ/ }).click();
    await expect(page.locator("h1")).toHaveText("買い物メモ");
  }
  await memoBox(page).fill(text);
  if (separate) {
    await page.getByRole("link", { name: /もどる/ }).click();
    await expect(page.locator("h1")).toHaveText("買い物リスト");
  }
}

/** ブラウザの電波を切る・戻す(online / offline の出来事も届ける) */
export async function goOffline(page: Page) {
  await page.context().setOffline(true);
  await page.evaluate(() => window.dispatchEvent(new Event("offline"))).catch(() => undefined);
}
export async function goOnline(page: Page) {
  await page.context().setOffline(false);
  await page.evaluate(() => window.dispatchEvent(new Event("online"))).catch(() => undefined);
}

export function contextOptions(use: Record<string, unknown>): BrowserContextOptions {
  const keys = ["viewport", "userAgent", "deviceScaleFactor", "isMobile", "hasTouch", "baseURL"];
  return Object.fromEntries(keys.filter((k) => k in use).map((k) => [k, use[k]])) as BrowserContextOptions;
}

type DbEntry = { id: string; name: string; source: string; is_checked: boolean; quantity: number; tab_id: string; item_id: string | null; prev_stock_level: string | null; deleted_at: string | null };
/** 生きている行(削除の印の無いもの) */
export const dbEntries = (h: string) =>
  sql(`select id, name, source, is_checked, quantity, tab_id, item_id, prev_stock_level, deleted_at from public.shopping_list where household_id = '${h}' and deleted_at is null order by sort_order, created_at, id`) as DbEntry[];
export const dbEntry = (h: string, name: string) => dbEntries(h).find((e) => e.name === name);
/** 最初のタブのメモ */
export const dbMemo = (h: string) => String(sql(`select memo from public.shopping_tab where id = '${h}'`)[0]?.memo ?? "");
export const setDbMemo = (h: string, body: string) => sql(`update public.shopping_tab set memo = '${body.replace(/'/g, "''")}' where id = '${h}'`);

/** この端末の IndexedDB(写し)の行数。保存されている(再読み込みしても残る)ことの確かめに使う */
export async function localCounts(page: Page): Promise<{ list: number; outbox: number; cursor: boolean } | null> {
  return page.evaluate(
    () =>
      new Promise<{ list: number; outbox: number; cursor: boolean } | null>((resolve) => {
        const open = indexedDB.open("motchiri-family");
        open.onerror = () => resolve(null);
        open.onsuccess = () => {
          const db = open.result;
          if (!db.objectStoreNames.contains("shoppingList")) {
            db.close();
            resolve(null);
            return;
          }
          const t = db.transaction(["shoppingList", "outbox", "meta"], "readonly");
          const out = { list: 0, outbox: 0, cursor: false };
          t.objectStore("shoppingList").count().onsuccess = (e) => (out.list = (e.target as IDBRequest<number>).result);
          t.objectStore("outbox").count().onsuccess = (e) => (out.outbox = (e.target as IDBRequest<number>).result);
          t.objectStore("meta").get("cursor").onsuccess = (e) => (out.cursor = (e.target as IDBRequest).result !== undefined);
          t.oncomplete = () => {
            db.close();
            resolve(out);
          };
        };
      }),
  );
}

/**
 * service worker が入り、この画面を受け持つまで待つ(precache は install のうちに済む)。
 * 画面を開いたあとに有効になった場合(最初の訪問。開いた画面は claim されないことがある)は、読み直して受け持たせる。
 */
export async function waitForServiceWorker(page: Page) {
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
  const controlled = () => page.evaluate(() => navigator.serviceWorker.controller !== null);
  for (let i = 0; i < 20 && !(await controlled()); i++) await page.waitForTimeout(250);
  if (!(await controlled())) {
    await page.reload();
    await expect.poll(controlled, { timeout: 15_000 }).toBe(true);
  }
}

/**
 * 書き込み(REST の GET 以外)の送信中の数を数え始める。返す関数は、送信中が 0 で、端末の送信待ち(買い物の行列)も 0 の状態が
 * 続けて2回(300ms 空けて)見えるまで待つ。再読み込みの前に使う。DB の値だけを見ると、削除が届く前の値でも通ってしまい、
 * 送りかけの操作の途中で読み直して、負荷が高いときに落ちる(stock-shopping.spec の「手入力」「品物の削除」の不安定の原因)
 */
export function trackWrites(page: Page): () => Promise<void> {
  let inflight = 0;
  const isWrite = (r: { url(): string; method(): string }) => r.url().includes("/rest/v1/") && r.method() !== "GET" && r.method() !== "HEAD";
  page.on("request", (r) => {
    if (isWrite(r)) inflight += 1;
  });
  const done = (r: { url(): string; method(): string }) => {
    if (isWrite(r)) inflight = Math.max(0, inflight - 1);
  };
  page.on("requestfinished", done);
  page.on("requestfailed", done);
  return async () => {
    let calm = 0;
    await expect
      .poll(
        async () => {
          const outbox = (await localCounts(page))?.outbox ?? 0;
          calm = inflight === 0 && outbox === 0 ? calm + 1 : 0;
          return calm;
        },
        { timeout: 20_000, intervals: [300] },
      )
      .toBeGreaterThanOrEqual(2);
  };
}
