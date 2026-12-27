import { expect, test, type Page } from "@playwright/test";
import { loginWith } from "./auth-helpers";
import { findHorizontalOverflow, findSmallTapTargets } from "./checks";
import { shotPath, stockWho } from "./stock-helpers";

// 画面の明るさ(ADR 0016)。読むだけなので、ほかの spec と世帯を共有してよい。
const theme = (page: Page) => page.evaluate(() => document.documentElement.dataset.theme);
const bodyColor = (page: Page) => page.evaluate(() => getComputedStyle(document.body).backgroundColor);
const pick = (page: Page, name: string) => page.getByRole("button", { name, exact: true }).click();
const DARK_GROUPED = "rgb(15, 13, 14)";

test("自動は端末の設定に付いていき、選んだ明るさは再読み込みしても残る", async ({ page }, info) => {
  await page.emulateMedia({ colorScheme: "light" });
  await loginWith(page, stockWho(info, 1));
  await expect(page.getByRole("button", { name: "自動", exact: true })).toHaveAttribute("aria-pressed", "true");
  expect(await theme(page)).toBe("light");
  await page.emulateMedia({ colorScheme: "dark" });
  await expect.poll(() => theme(page)).toBe("dark");
  await expect.poll(() => bodyColor(page)).toBe(DARK_GROUPED);
  await page.screenshot({ path: shotPath(info, "theme-top-dark") });
  expect(await findHorizontalOverflow(page)).toBeNull();
  expect(await findSmallTapTargets(page)).toEqual([]);

  await pick(page, "ライト");
  await expect.poll(() => theme(page)).toBe("light");
  await page.reload();
  await expect(page.getByRole("button", { name: "ライト", exact: true })).toHaveAttribute("aria-pressed", "true");
  expect(await theme(page)).toBe("light");

  await page.emulateMedia({ colorScheme: "light" });
  await pick(page, "ダーク");
  await page.reload();
  await expect(page.getByRole("button", { name: "ダーク", exact: true })).toHaveAttribute("aria-pressed", "true");
  await expect.poll(() => bodyColor(page)).toBe(DARK_GROUPED);

  await pick(page, "自動");
  await expect.poll(() => theme(page)).toBe("light");
});
