// 週次通知の本文と日付。Deno と Node(単体テスト)の両方から読むので、外の依存を持たない。

export type DigestItem = { name: string; dueOn: string };

const DAY = 86_400_000;
const LIMIT = 5000; // LINE の1通の上限(UTF-16 の長さ)

/** 日本時間の今日(YYYY-MM-DD) */
export function jstToday(now: Date): string {
  return new Date(now.getTime() + 9 * 3_600_000).toISOString().slice(0, 10);
}

const weekday = (date: string) => new Date(`${date}T00:00:00Z`).getUTCDay();

/** 次の金曜(今日が金曜なら今日)。土曜に送ると6日後 */
export function nextFriday(today: string): string {
  const days = (5 - weekday(today) + 7) % 7;
  return new Date(Date.parse(`${today}T00:00:00Z`) + days * DAY).toISOString().slice(0, 10);
}

const short = (date: string) => `${Number(date.slice(5, 7))}/${Number(date.slice(8, 10))}`;

/** 本文(docs の正典 weekly-digest)。items は次の金曜までのもの。 */
export function buildMessage(today: string, items: readonly DigestItem[], url: string): string {
  const sorted = [...items].sort((a, b) => a.dueOn.localeCompare(b.dueOn) || a.name.localeCompare(b.name, "ja"));
  const head = `今週のやること(${short(today)} ${"日月火水木金土"[weekday(today)]})`;
  const render = (shown: readonly DigestItem[], rest: number) => {
    const blocks = [head];
    for (const [title, list] of [
      ["【期限切れ】", shown.filter((i) => i.dueOn < today)],
      ["【今週まで】", shown.filter((i) => i.dueOn >= today)],
    ] as const) {
      if (list.length > 0) blocks.push([title, ...list.map((i) => `・${i.name}(${short(i.dueOn)})`)].join("\n"));
    }
    if (sorted.length === 0) blocks.push("該当なし");
    if (rest > 0) blocks.push(`ほか ${rest} 件`);
    blocks.push(url);
    return blocks.join("\n\n");
  };
  let count = sorted.length;
  let text = render(sorted, 0);
  while (text.length > LIMIT && count > 0) {
    count -= 1;
    text = render(sorted.slice(0, count), sorted.length - count);
  }
  return text;
}

/** 同じ週の同じ宛先には同じ値になる再送キー(UUID の形。LINE は24時間これを覚える) */
export async function retryKey(sentFor: string, userId: string): Promise<string> {
  const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`${sentFor}:${userId}`)));
  const hex = [...hash.slice(0, 16)].map((b) => b.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-a${hex.slice(17, 20)}-${hex.slice(20)}`;
}
