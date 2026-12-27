// 週次通知の処理。環境変数と fetch を受け取る(単体テストは作りものを渡す)。
import { buildMessage, type DigestItem, jstToday, nextFriday, retryKey } from "./digest.ts";

export type Env = {
  supabaseUrl: string;
  supabaseKey: string;
  lineToken: string;
  cronSecret: string;
  appUrl: string;
};

type Target = { user_id: string; household_id: string; line_user_id: string };
type LogRow = { user_id: string; ok: boolean; message: string };
type Db = <T>(path: string, init?: RequestInit) => Promise<T>;

// 通知に載せる項目を返すモジュール(PT-07)。倉庫の食材(ST-N01)は、ここに足す。
const modules: readonly ((db: Db, householdId: string, until: string) => Promise<DigestItem[]>)[] = [
  async (db, householdId, until) => {
    const rows = await db<{ name: string; due_on: string }[]>(
      `chore?select=name,due_on&household_id=eq.${householdId}&due_on=lte.${until}`,
    );
    return rows.map((r) => ({ name: r.name, dueOn: r.due_on }));
  },
];

export async function handle(req: Request, env: Env, fetcher: typeof fetch, now: Date): Promise<Response> {
  // cron だけが知る秘密。未設定なら誰も通さない
  if (req.method !== "POST" || !env.cronSecret || req.headers.get("x-digest-secret") !== env.cronSecret) {
    return new Response("forbidden", { status: 403 });
  }

  const db: Db = async <T>(path: string, init?: RequestInit) => {
    const headers: Record<string, string> = { apikey: env.supabaseKey, "content-type": "application/json" };
    // 旧い形のキー(JWT)は Authorization にも要る
    if (env.supabaseKey.startsWith("eyJ")) headers.authorization = `Bearer ${env.supabaseKey}`;
    const res = await fetcher(`${env.supabaseUrl}/rest/v1/${path}`, { ...init, headers: { ...headers, ...init?.headers } });
    if (!res.ok) throw new Error(`db ${res.status}`);
    const text = await res.text();
    return (text ? JSON.parse(text) : null) as T;
  };

  const today = jstToday(now);
  const targets = await db<Target[]>("notification_targets?select=user_id,household_id,line_user_id");
  const result = { sent: 0, failed: 0, skipped: 0 };

  for (const target of targets) {
    const logs = await db<LogRow[]>(
      `notification_log?select=user_id,ok,message&sent_for=eq.${today}&household_id=eq.${target.household_id}&order=created_at.asc`,
    );
    const mine = logs.filter((l) => l.user_id === target.user_id);
    if (mine.some((l) => l.ok)) {
      result.skipped += 1;
      continue;
    }

    // 再送と2人目は、同じ週の同じ本文を使う
    let message = mine[0]?.message || logs[0]?.message || "";
    let status: number | null = null;
    let ok = false;
    try {
      if (!message) {
        const items = (await Promise.all(modules.map((m) => m(db, target.household_id, nextFriday(today))))).flat();
        message = buildMessage(today, items, env.appUrl);
      }
      const res = await fetcher("https://api.line.me/v2/bot/message/push", {
        method: "POST",
        headers: {
          authorization: `Bearer ${env.lineToken}`,
          "content-type": "application/json",
          "x-line-retry-key": await retryKey(today, target.user_id),
        },
        body: JSON.stringify({ to: target.line_user_id, messages: [{ type: "text", text: message }] }),
      });
      status = res.status;
      // 409 は、同じ再送キーが受け付け済み(届いている)
      ok = res.ok || res.status === 409;
    } catch (error) {
      console.error("weekly-digest: send failed", error instanceof Error ? error.message : "unknown");
    }
    await db("notification_log", {
      method: "POST",
      body: JSON.stringify({
        household_id: target.household_id,
        user_id: target.user_id,
        sent_for: today,
        ok,
        status,
        message,
      }),
    });
    if (ok) result.sent += 1;
    else result.failed += 1;
  }

  return Response.json(result);
}
