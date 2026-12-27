// 宛先の取得のための、一時的な webhook(ADR 0003)。メッセージを送った人に、その人の LINE のユーザー ID を返信する。
// 2人の ID を登録したら、この関数は消す。

export type Env = { channelSecret: string; lineToken: string };

type LineEvent = { replyToken?: string; source?: { userId?: string } };

export async function verifySignature(body: string, signature: string, secret: string): Promise<boolean> {
  if (!secret || !signature) return false;
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey("raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const mac = new Uint8Array(await crypto.subtle.sign("HMAC", key, encoder.encode(body)));
  return btoa(String.fromCharCode(...mac)) === signature;
}

export async function handle(req: Request, env: Env, fetcher: typeof fetch): Promise<Response> {
  const body = await req.text();
  if (!(await verifySignature(body, req.headers.get("x-line-signature") ?? "", env.channelSecret))) {
    return new Response("forbidden", { status: 403 });
  }
  const { events = [] } = JSON.parse(body) as { events?: LineEvent[] };
  for (const event of events) {
    const userId = event.source?.userId;
    if (!event.replyToken || !userId) continue;
    await fetcher("https://api.line.me/v2/bot/message/reply", {
      method: "POST",
      headers: { authorization: `Bearer ${env.lineToken}`, "content-type": "application/json" },
      body: JSON.stringify({ replyToken: event.replyToken, messages: [{ type: "text", text: userId }] }),
    });
  }
  return new Response("ok");
}
