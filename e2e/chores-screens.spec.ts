import { expect, test, type Page } from "@playwright/test";
import { findBottomOverlap, findHorizontalOverflow, findSmallInputs, findSmallTapTargets } from "./checks";
import { choreHousehold, choreId, doneButton, noteId, openChores, resetChores, seedChores } from "./chores-helpers";
import { shotPath } from "./stock-helpers";

// やることと覚書の画面ごとのスクリーンショットと検査。承認済みの画像(docs/design/chores/screenshots/)と見比べる。
// 見える範囲と、一番下まで送った所(-scrolled)の両方で、はみ出し・小さいタップ先・下の帯の重なりを見る(R3-19)。
const SUITE = "cshots" as const;
test.describe.configure({ mode: "serial" });

type Shot = { name: string; url: string | ((h: string) => string); prepare?: (page: Page, h: string) => Promise<void> };
const edit = (h: string) => `chores/edit/?id=${choreId(h, "換気扇の掃除")}`;
const shots: Shot[] = [
  { name: "list", url: "chores/" },
  { name: "list-desc", url: "chores/", prepare: (p) => p.getByRole("button", { name: "期限が遠い順" }).click() },
  { name: "done", url: "chores/", prepare: (p) => doneButton(p, "換気扇の掃除").click() },
  {
    name: "empty",
    url: "chores/",
    prepare: async (p, h) => {
      resetChores(h);
      await p.reload();
      await expect(p.getByText("やることはまだありません")).toBeVisible();
    },
  },
  {
    name: "offline",
    url: "chores/",
    prepare: async (p) => {
      await p.evaluate(() => window.dispatchEvent(new Event("offline")));
      await expect(p.getByText("電波がありません")).toBeVisible();
    },
  },
  {
    name: "error",
    url: "chores/",
    prepare: async (p) => {
      await p.route(/\/rest\/v1\/chore/, (route) => route.fulfill({ status: 500, json: {} }));
      await p.reload();
      await expect(p.getByRole("heading", { name: "つながりませんでした" })).toBeVisible({ timeout: 15_000 });
    },
  },
  { name: "new", url: "chores/new/" },
  {
    name: "edit",
    url: edit,
    prepare: async (p) => {
      await p.getByLabel("期限", { exact: true }).fill("2027-04-30");
      await expect(p.getByRole("button", { name: "この日にする" })).toBeVisible();
    },
  },
  { name: "log", url: edit, prepare: (p) => p.getByRole("button", { name: "2026/9/20(日)の記録を直す" }).click() },
  {
    name: "log-delete",
    url: edit,
    prepare: async (p) => {
      await p.getByRole("button", { name: "2026/9/20(日)の記録を直す" }).click();
      await p.getByRole("button", { name: "この記録を削除" }).click();
    },
  },
  { name: "delete", url: edit, prepare: (p) => p.getByRole("button", { name: "このやることを削除" }).click() },
  { name: "notes", url: "chores/notes/" },
  { name: "notes-menu", url: "chores/notes/", prepare: (p) => p.getByRole("button", { name: "その他" }).click() },
  { name: "note-new", url: "chores/note-new/" },
  { name: "note-edit", url: (h) => `chores/note-edit/?id=${noteId(h, "防災グッズの状況")}` },
  { name: "archive", url: "chores/archive/" },
];

for (const shot of shots) {
  test(`スクリーンショット: ${shot.name}`, async ({ page }, info) => {
    const h = choreHousehold(info, SUITE);
    resetChores(h);
    seedChores(h);
    await openChores(page, info, 1, SUITE);
    await page.goto(typeof shot.url === "string" ? shot.url : shot.url(h));
    await expect(page.locator("h1")).toHaveCount(1);
    await expect(page.locator("main")).not.toBeEmpty();
    await page.waitForLoadState("networkidle").catch(() => {});
    await shot.prepare?.(page, h);
    for (const suffix of ["", "-scrolled"]) {
      if (suffix) await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
      await page.waitForTimeout(400); // 出入りの動きが落ち着くまで
      await page.screenshot({ path: shotPath(info, `ch-${shot.name}${suffix}`) });
      expect(await findHorizontalOverflow(page), "横スクロールが出ている").toBeNull();
      expect(await findSmallInputs(page), "16px 未満の入力欄がある").toEqual([]);
      expect(await findSmallTapTargets(page), "44px 未満の押せる範囲がある").toEqual([]);
      expect(await findBottomOverlap(page), "下の帯が重なっている").toBeNull();
    }
  });
}
