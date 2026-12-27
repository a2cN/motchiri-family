import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { handle as webhook } from "../supabase/functions/line-webhook/handler";
import { buildMessage, jstToday, nextFriday, retryKey } from "../supabase/functions/weekly-digest/digest";
import { handle } from "../supabase/functions/weekly-digest/handler";

const URL_ = "https://example.test/chores/";

describe("週次通知の本文(docs の正典 weekly-digest)", () => {
  it("土曜 8:00 JST(金曜 23:00 UTC)は土曜、次の金曜は6日後", () => {
    expect(jstToday(new Date("2026-12-25T23:00:00Z"))).toBe("2026-12-26");
    expect(nextFriday("2026-12-26")).toBe("2027-01-01");
    expect(nextFriday("2027-01-01")).toBe("2027-01-01");
  });
  it("期限切れと今週までに分けて、期限の近い順。当日は今週まで", () => {
    const items = [
      { name: "年賀状を出す", dueOn: "2026-12-31" },
      { name: "浄水器の交換", dueOn: "2026-12-24" },
      { name: "布団を干す", dueOn: "2026-12-26" },
      { name: "換気扇の掃除", dueOn: "2026-12-20" },
    ];
    expect(buildMessage("2026-12-26", items, URL_)).toBe(
      `今週のやること(12/26 土)\n\n【期限切れ】\n・換気扇の掃除(12/20)\n・浄水器の交換(12/24)\n\n【今週まで】\n・布団を干す(12/26)\n・年賀状を出す(12/31)\n\n${URL_}`,
    );
  });
  it("無いときは「該当なし」", () => {
    expect(buildMessage("2026-12-26", [], URL_)).toBe(`今週のやること(12/26 土)\n\n該当なし\n\n${URL_}`);
  });
  it("5000 字を超えないように、残りを件数にする", () => {
    const items = Array.from({ length: 200 }, (_, i) => ({ name: "あ".repeat(100) + i, dueOn: "2026-12-26" }));
    const text = buildMessage("2026-12-26", items, URL_);
    expect(text.length).toBeLessThanOrEqual(5000);
    expect(text).toMatch(/ほか \d+ 件\n\nhttps/);
  });
  it("再送キーは、週と宛先が同じなら同じ UUID", async () => {
    const a = await retryKey("2026-12-26", "u1");
    expect(a).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-a[0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(await retryKey("2026-12-26", "u1")).toBe(a);
    expect(await retryKey("2026-12-26", "u2")).not.toBe(a);
  });
});

/** notification_log を覚える、作りものの DB と LINE */
function fake(push: (to: string) => number) {
  const logs: { user_id: string; ok: boolean; message: string; sent_for: string }[] = [];
  const pushed: { to: string; text: string }[] = [];
  let chores = [{ name: "布団を干す", due_on: "2026-12-27" }];
  const fetcher = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    if (url.startsWith("https://api.line.me")) {
      const body = JSON.parse(String(init?.body));
      pushed.push({ to: body.to, text: body.messages[0].text });
      return new Response("{}", { status: push(body.to) });
    }
    if (url.includes("notification_targets")) {
      return Response.json([1, 2].map((n) => ({ user_id: `u${n}`, household_id: "h", line_user_id: `L${n}` })));
    }
    if (url.includes("/chore?")) return Response.json(chores);
    if (init?.method === "POST") {
      logs.push(JSON.parse(String(init.body)));
      return new Response(null, { status: 201 });
    }
    return Response.json(logs);
  }) as typeof fetch;
  return { logs, pushed, fetcher, change: () => (chores = []) };
}

const env = { supabaseUrl: "http://db", supabaseKey: "k", lineToken: "t", cronSecret: "s", appUrl: URL_ };
const call = (secret: string) => new Request("http://f", { method: "POST", headers: { "x-digest-secret": secret } });
const now = new Date("2026-12-25T23:00:00Z");

describe("週次通知の送信", () => {
  it("秘密が違う・未設定なら何もしない", async () => {
    const f = fake(() => 200);
    expect((await handle(call("x"), env, f.fetcher, now)).status).toBe(403);
    expect((await handle(call(""), { ...env, cronSecret: "" }, f.fetcher, now)).status).toBe(403);
    expect(f.pushed).toHaveLength(0);
  });
  it("2人に同じ内容を送り、もう一度呼んでも送らない", async () => {
    const f = fake(() => 200);
    await handle(call("s"), env, f.fetcher, now);
    await handle(call("s"), env, f.fetcher, now);
    expect(f.pushed.map((p) => p.to)).toEqual(["L1", "L2"]);
    expect(f.pushed[0].text).toBe(f.pushed[1].text);
    expect(f.logs.map((l) => l.ok)).toEqual([true, true]);
  });
  it("失敗は記録し、次の呼び出しで失敗した人にだけ同じ本文を送る", async () => {
    let fail = true;
    const f = fake((to) => (to === "L2" && fail ? 500 : 200));
    await handle(call("s"), env, f.fetcher, now);
    fail = false;
    f.change();
    await handle(call("s"), env, f.fetcher, now);
    expect(f.pushed.map((p) => p.to)).toEqual(["L1", "L2", "L2"]);
    expect(f.pushed[2].text).toBe(f.pushed[1].text);
    expect(f.logs.map((l) => l.ok)).toEqual([true, false, true]);
  });
  it("409(受け付け済み)は成功", async () => {
    const f = fake(() => 409);
    await handle(call("s"), env, f.fetcher, now);
    expect(f.logs.every((l) => l.ok)).toBe(true);
  });
});

describe("宛先の取得の webhook", () => {
  const body = JSON.stringify({ events: [{ replyToken: "r", source: { userId: "U1" } }] });
  const sign = (secret: string) => createHmac("sha256", secret).update(body).digest("base64");
  const run = async (signature: string) => {
    const replies: string[] = [];
    const res = await webhook(
      new Request("http://f", { method: "POST", body, headers: { "x-line-signature": signature } }),
      { channelSecret: "cs", lineToken: "t" },
      (async (_u: unknown, init?: RequestInit) => (replies.push(JSON.parse(String(init?.body)).messages[0].text), new Response())) as typeof fetch,
    );
    return { status: res.status, replies };
  };
  it("署名が合うときだけ、ID を返信する", async () => {
    expect(await run(sign("cs"))).toEqual({ status: 200, replies: ["U1"] });
    expect(await run(sign("other"))).toEqual({ status: 403, replies: [] });
    expect(await run("")).toEqual({ status: 403, replies: [] });
  });
});
