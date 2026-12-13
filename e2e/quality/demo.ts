import type { Page, TestInfo } from "@playwright/test";

// 受け入れ基準ごとのデモ動画。章の名前に基準の ID を付け、人はその動画を見て違和感を書く。
// 動画は圧縮されるので、画素単位の検査の代わりにはしない。
export async function recordDemo(
  page: Page,
  testInfo: TestInfo,
  run: (chapter: (title: string) => Promise<void>) => Promise<void>,
) {
  const file = testInfo.outputPath("demo.webm");
  await page.screencast.start({ path: file });
  try {
    await page.screencast.showActions();
    await run(async (title) => {
      await page.screencast.showChapter(title, { duration: 1000 });
    });
  } finally {
    await page.screencast.stop();
    await testInfo.attach("demo", { path: file, contentType: "video/webm" });
  }
}
