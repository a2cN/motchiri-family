import AxeBuilder from "@axe-core/playwright";
import type { Locator, Page, Route } from "@playwright/test";

// どの画面にも共通の品質の検査。アプリ固有の言葉やセレクタは持たず、呼ぶ側から渡す。
// 検査が空振りしないことは quality.spec.ts が、わざと違反を入れた DOM で確かめる。

const DEFAULT_PARTS = 'a[href], button, input, textarea, select, summary, h1, h2, li, [role="button"], [role="tab"]';

/**
 * 表示したあとに、部品が動いたか・遅れて出たか。
 * WebKit は layout-shift の計測 API を持たないので、要素の位置を直接比べる。
 * 呼ぶのは「利用者に画面が出た」と言える時点(見出しが見えた直後など)。そこから settleMs の変化を見る。
 */
export async function findLateShifts(page: Page, { settleMs = 1500, tolerance = 1, selector = DEFAULT_PARTS } = {}) {
  return page.evaluate(
    async ({ settleMs, tolerance, selector }) => {
      const visible = () =>
        Array.from(document.querySelectorAll(selector)).filter(
          (el) => el.getClientRects().length > 0 && getComputedStyle(el).visibility !== "hidden",
        );
      // 文書の中の位置にする(スクロールは動きに数えない)
      const position = (el: Element) => {
        const r = el.getBoundingClientRect();
        return { x: r.x + window.scrollX, y: r.y + window.scrollY };
      };
      const name = (el: Element) =>
        (el.getAttribute("aria-label") || el.textContent || "").trim().slice(0, 30) || el.tagName.toLowerCase();

      const before = new Map(visible().map((el) => [el, position(el)]));
      await new Promise((resolve) => setTimeout(resolve, settleMs));

      // 同じ名前の要素が消えて作り直されたもの(React の再描画など)は、作り直す前の位置と比べる
      const after = visible();
      const gone = Array.from(before.keys()).filter((el) => !after.includes(el));
      const moved: { name: string; dx: number; dy: number }[] = [];
      const appeared: string[] = [];
      for (const el of after) {
        let from = before.get(el);
        if (!from) {
          const twin = gone.findIndex((old) => old.tagName === el.tagName && name(old) === name(el));
          if (twin < 0) {
            appeared.push(name(el));
            continue;
          }
          from = before.get(gone[twin]);
          gone.splice(twin, 1);
        }
        if (!from) continue;
        const to = position(el);
        const dx = to.x - from.x;
        const dy = to.y - from.y;
        if (Math.abs(dx) > tolerance || Math.abs(dy) > tolerance) moved.push({ name: name(el), dx, dy });
      }
      return { moved, appeared };
    },
    { settleMs, tolerance, selector },
  );
}

/**
 * 最初に描かれた直後のタップ。静的書き出しでは、JavaScript が結びつく前のタップは捨てられる。
 * 呼んだあと、呼ぶ側が「タップの結果が出ること」を確かめる。
 */
export async function tapOnFirstPaint(page: Page, url: string, selector: string) {
  await page.goto(url, { waitUntil: "commit" });
  const handle = await page.waitForSelector(selector, { state: "visible" });
  const box = await handle.boundingBox();
  if (!box) throw new Error(`${selector} の位置が取れない`);
  // click() の自動の待ち(要素が止まるのを待つ)を通さず、その場をすぐに押す
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
}

/**
 * キーボードが出たとき、入力欄が固定の帯などに隠れていないか。
 * 画面(layout viewport)の高さを縮める近似で、Android の Chrome に近い。
 * iOS の Safari は visual viewport だけが縮み、固定の帯がキーボードの裏に残ったり画面がずれたりする。
 * その挙動はここでは再現できないので、iOS の確認は実機に残る。
 */
export async function findHiddenByKeyboard(page: Page, input: Locator, keyboardHeight = 336) {
  const viewport = page.viewportSize();
  if (!viewport) throw new Error("viewport の大きさが要る");
  await input.focus();
  await page.setViewportSize({ width: viewport.width, height: viewport.height - keyboardHeight });
  try {
    return await input.evaluate(async (el) => {
      // 画面の大きさの変化を受けて位置を直す処理を待つ
      await new Promise((resolve) => setTimeout(resolve, 300));
      // 本物のブラウザは、キーボードが出ると入力欄を見える所までスクロールする。それをまねる
      el.scrollIntoView({ block: "nearest" });
      const r = el.getBoundingClientRect();
      if (r.top < 0 || r.bottom > window.innerHeight) {
        return { reason: "outside" as const, top: r.top, bottom: r.bottom, height: window.innerHeight };
      }
      // 上端と下端の内側の点に、別の部品が重なっていないか
      for (const y of [r.top + 2, r.bottom - 2]) {
        const top = document.elementFromPoint(r.left + r.width / 2, y);
        if (top && top !== el && !el.contains(top)) {
          return { reason: "covered" as const, by: top.outerHTML.slice(0, 80) };
        }
      }
      return null;
    });
  } finally {
    await page.setViewportSize(viewport);
  }
}

/** 通信を止めたままにする(読み込み中の表示を確かめる)。返す関数で流す。 */
export async function holdRequests(page: Page, url: string | RegExp) {
  let release!: () => void;
  const gate = new Promise<void>((resolve) => (release = resolve));
  const handler = async (route: Route) => {
    await gate;
    await route.fallback();
  };
  await page.route(url, handler);
  // 自分の route は残したままにする(外すと、止まっている通信と競合する)。流したあとは素通しになる
  return () => release();
}

/** 通信を失敗させる(失敗の表示を確かめる)。 */
export async function failRequests(page: Page, url: string | RegExp) {
  await page.route(url, (route) => route.abort("failed"));
}

/**
 * 表示と操作の速さ。閾値は LCP 2500ms、操作 200ms(Core Web Vitals)。
 * 手元の機械の値は、実際の端末の近似でしかない。取れなかった値は null。
 */
export async function readSpeed(page: Page) {
  return page.evaluate(async () => {
    const read = (type: string, extra: object = {}) =>
      new Promise<PerformanceEntry[]>((resolve) => {
        const entries: PerformanceEntry[] = [];
        new PerformanceObserver((list) => entries.push(...list.getEntries())).observe({ type, buffered: true, ...extra });
        setTimeout(() => resolve(entries), 200);
      });
    const paints = await read("largest-contentful-paint");
    const events = await read("event", { durationThreshold: 16 });
    return {
      lcp: paints.length ? paints[paints.length - 1].startTime : null,
      slowestInteraction: events.length ? Math.max(...events.map((e) => e.duration)) : null,
    };
  });
}

/** WCAG 2.2 AA のうち、機械で分かる違反。 */
export async function findA11yViolations(page: Page) {
  const result = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
  return result.violations.map((v) => ({ id: v.id, targets: v.nodes.map((n) => n.target.join(" ")) }));
}
