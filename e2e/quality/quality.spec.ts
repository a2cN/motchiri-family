import { statSync } from "node:fs";
import { expect, test } from "@playwright/test";
import {
  failRequests,
  findA11yViolations,
  findHiddenByKeyboard,
  findLateShifts,
  holdRequests,
  readSpeed,
  tapOnFirstPaint,
} from "./checks";
import { recordDemo } from "./demo";

// 共通の検査の自己テスト。違反を入れた DOM で「違反あり」、直した DOM で「違反なし」になること。
const ORIGIN = "http://quality.test";

async function serve(page: import("@playwright/test").Page, body: string) {
  await page.route(`${ORIGIN}/**`, (route) =>
    route.fulfill({
      contentType: "text/html; charset=utf-8",
      body: `<!doctype html><html lang="ja"><head><meta charset="utf-8"><title>t</title><meta name="viewport" content="width=device-width"></head><body>${body}</body></html>`,
    }),
  );
  await page.goto(`${ORIGIN}/`);
}

test.describe("共通の検査の自己テスト", () => {
  test("あとから出た部品と、押し下げられた部品を検出する", async ({ page }) => {
    await serve(
      page,
      `<div id="slot"></div><button>下のボタン</button>
       <script>setTimeout(() => { slot.innerHTML = '<a href="#" style="display:block;height:60px">お知らせ</a>' }, 300)</script>`,
    );
    const result = await findLateShifts(page, { settleMs: 800 });
    expect(result.appeared).toEqual(["お知らせ"]);
    expect(result.moved.map((x) => x.name)).toEqual(["下のボタン"]);
  });

  test("場所が先に取ってあれば、動きは検出しない", async ({ page }) => {
    await serve(page, '<h1>見出し</h1><button>ボタン</button>');
    expect(await findLateShifts(page, { settleMs: 300 })).toEqual({ moved: [], appeared: [] });
  });

  const tapPage = (delay: number) =>
    `<meta charset="utf-8"><button style="height:48px">追加</button><p id="out"></p>
     <script>const bind = () => document.querySelector("button").onclick = () => out.textContent = "追加した";
     ${delay ? `setTimeout(bind, ${delay})` : "bind()"}</script>`;

  for (const [delay, expected] of [
    [0, "追加した"],
    [3000, ""],
  ] as const) {
    test(`最初の描画の直後のタップ(結びつきの遅れ ${delay}ms)`, async ({ page }) => {
      await page.route(`${ORIGIN}/**`, (route) =>
        route.fulfill({ contentType: "text/html; charset=utf-8", body: `<!doctype html>${tapPage(delay)}` }),
      );
      await tapOnFirstPaint(page, `${ORIGIN}/`, "button");
      await expect(page.locator("#out")).toHaveText(expected, { timeout: 500 });
    });
  }

  test("キーボードの高さだけ縮めると、下に固定した帯に隠れる入力欄を検出する", async ({ page }) => {
    await serve(
      page,
      '<div style="position:fixed;left:0;right:0;bottom:0;height:120px;background:#000"><input aria-label="品名" style="font-size:16px;height:40px"></div><div style="position:fixed;left:0;right:0;bottom:0;height:200px;background:#333"></div>',
    );
    expect(await findHiddenByKeyboard(page, page.locator("input"))).toMatchObject({ reason: "covered" });
  });

  test("長い画面の下の入力欄は、スクロールして見えるなら検出しない", async ({ page }) => {
    await serve(page, '<div style="height:2000px"></div><input aria-label="品名" style="display:block;font-size:16px;height:40px">');
    expect(await findHiddenByKeyboard(page, page.locator("input"))).toBeNull();
  });

  test("作り直されただけで同じ位置の部品は、あとから出たと数えない", async ({ page }) => {
    await serve(
      page,
      `<div id="list"><button>牛乳</button></div>
       <script>setTimeout(() => { list.innerHTML = '<button>牛乳</button>' }, 200)</script>`,
    );
    expect(await findLateShifts(page, { settleMs: 600 })).toEqual({ moved: [], appeared: [] });
  });

  test("固定の帯に重なる入力欄を検出し、重ならなければ検出しない", async ({ page }) => {
    const input = '<input aria-label="品名" style="display:block;font-size:16px;height:40px">';
    await serve(page, `${input}<div style="position:fixed;left:0;right:0;top:0;height:30px;background:#000"></div>`);
    expect(await findHiddenByKeyboard(page, page.locator("input"))).toMatchObject({ reason: "covered" });
    await serve(page, input);
    expect(await findHiddenByKeyboard(page, page.locator("input"))).toBeNull();
  });

  test("通信を止める・流す・失敗させる", async ({ page }) => {
    await serve(page, "<p>x</p>");
    const fetchIt = () =>
      page.evaluate(() =>
        fetch("/data").then(
          () => "ok",
          () => "failed",
        ),
      );
    const release = await holdRequests(page, `${ORIGIN}/data`);
    let done = false;
    const pending = fetchIt().then((r) => ((done = true), r));
    await page.waitForTimeout(300);
    expect(done).toBe(false);
    release();
    expect(await pending).toBe("ok");
    await failRequests(page, `${ORIGIN}/data`);
    expect(await fetchIt()).toBe("failed");
  });

  test("遅い操作の時間が取れる", async ({ page }) => {
    await serve(
      page,
      `<h1>見出し</h1><button style="height:48px">重い</button>
       <script>document.querySelector("button").onclick = () => { const end = Date.now() + 300; while (Date.now() < end); }</script>`,
    );
    await page.locator("button").click();
    await page.waitForTimeout(300);
    const speed = await readSpeed(page);
    expect(speed.lcp).not.toBeNull();
    expect(speed.slowestInteraction).toBeGreaterThan(200);
  });

  test("名前の無いボタンを検出する", async ({ page }) => {
    await serve(page, '<main><h1>x</h1><button style="width:48px;height:48px"></button></main>');
    expect((await findA11yViolations(page)).map((v) => v.id)).toContain("button-name");
  });

  test("章つきの動画が出る", async ({ page }, testInfo) => {
    await serve(page, '<button style="height:48px">追加</button>');
    await recordDemo(page, testInfo, async (chapter) => {
      await chapter("AC-01 追加する");
      await page.locator("button").click();
    });
    expect(statSync(testInfo.outputPath("demo.webm")).size).toBeGreaterThan(0);
  });
});
