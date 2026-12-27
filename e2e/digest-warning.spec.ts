import { expect, test } from "@playwright/test";
import { findHorizontalOverflow } from "./checks";
import { choreHousehold, openChores } from "./chores-helpers";
import { sql } from "./db";

// 週次通知を送れなかったときのトップの警告(docs の正典 weekly-digest)。世帯はやること用の C-<project>。
test.describe.configure({ mode: "serial" });

const log = (household: string, user: number, date: string, ok: boolean) =>
  sql(
    `insert into public.notification_log (household_id, user_id, sent_for, ok, message)
     values ('${household}', '00000000-0000-4000-8000-00000000000${user}', '${date}', ${ok}, 'x')`,
  );

test("直近の送信に失敗があれば出し、次の送信が成功すれば消える", async ({ page }, info) => {
  const h = choreHousehold(info);
  sql(`delete from public.notification_log where household_id = '${h}'`);
  await openChores(page, info);
  const warning = page.getByText("LINE の通知を送れませんでした");

  log(h, 1, "2026-12-19", true);
  log(h, 1, "2026-12-26", true);
  log(h, 2, "2026-12-26", false);
  await page.goto("./");
  await expect(warning).toBeVisible();
  await expect(page.getByText("12/26(土)の分です。")).toBeVisible();
  expect(await findHorizontalOverflow(page)).toBeNull();
  await page.screenshot({ path: `${process.env.E2E_SCREENSHOT_DIR ?? "e2e-artifacts/screenshots"}/${info.project.name}-digest-warning.png` });

  log(h, 2, "2026-12-26", true); // 再送が成功
  await page.reload();
  await expect(page.getByRole("link", { name: /もっちり倉庫/ })).toBeVisible();
  await expect(warning).toHaveCount(0);
});
