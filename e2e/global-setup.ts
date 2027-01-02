import { createHmac, randomUUID } from "node:crypto";
import { cli, parseJson, sql } from "./db";

// E2E の前に、ローカルの Supabase にテストの利用者と世帯を作る(30_architecture.md Interfaces §8)。
//   世帯 A: A1・A2 / 世帯 B: B1 / 世帯に結びつけない: U0
//   倉庫: 画面サイズ(project)ごと・spec のファイルごとに別の世帯(下の STOCK_HOUSEHOLDS)。別のファイルが同じ世帯を同時に触らないため(D-21)
// メールは e2e-…@example.com(架空)、パスワードは実行のたびの乱数。ローカルの秘密のキーはこのプロセスのメモリの中だけ(ファイルにもログにも出さない)。
// 値は環境変数でテストのワーカーに渡す(E2E_…)。ローカル(127.0.0.1)以外には、何もしない。
export const STOCK_PROJECTS = ["ipad-portrait", "ipad-landscape", "iphone-portrait"] as const;

/** 世帯の環境変数の名前と、その利用者(e2e/stock-helpers.ts の SUITE_KEYS と対) */
const STOCK_HOUSEHOLDS: ReadonlyArray<readonly [string, readonly string[]]> = [
  ["HOUSEHOLD_ID", ["S1", "S2"]],
  ["SHOTS_HOUSEHOLD_ID", ["SH"]],
  ["MASTER_HOUSEHOLD_ID", ["M1", "M2"]],
  ["MSHOTS_HOUSEHOLD_ID", ["MS"]],
  ["SUPPLY_HOUSEHOLD_ID", ["D1", "D2"]],
  ["SSHOTS_HOUSEHOLD_ID", ["DS"]],
  ["SHOPPING_HOUSEHOLD_ID", ["L1", "L2"]],
  ["LSHOTS_HOUSEHOLD_ID", ["LS"]],
  ["SYNC_HOUSEHOLD_ID", ["Y1", "Y2"]],
  ["OFFLINE_HOUSEHOLD_ID", ["O1", "O2"]],
  ["FEEDBACK_HOUSEHOLD_ID", ["FB"]],
  ["SAFE_HOUSEHOLD_ID", ["SA"]],
  ["LAYOUT_HOUSEHOLD_ID", ["LY"]],
  ["LISTS_HOUSEHOLD_ID", ["T1", "T2"]],
  ["ROUTE_HOUSEHOLD_ID", ["R1", "R2"]],
  ["CHORES_HOUSEHOLD_ID", ["C1", "C2"]],
  ["CSHOTS_HOUSEHOLD_ID", ["CS"]],
  ["RECIPES_HOUSEHOLD_ID", ["V1", "V2"]],
  ["GOALS_HOUSEHOLD_ID", ["G1", "G2"]],
];

/**
 * ローカルの Realtime は、知らせが1秒100件(平均)を超えると捨てる。準備の SQL が多くの行を作り直すので、並べて流すと超えて、
 * 2人の反映のテストが落ちる。上限を上げておく(DB の値を直しても起動中は読み直さないので、管理用の API を使う)。
 */
async function raiseRealtimeLimit(apiUrl: string, jwtSecret: string, adminKey: string) {
  const part = (o: object) => Buffer.from(JSON.stringify(o)).toString("base64url");
  const head = `${part({ alg: "HS256", typ: "JWT" })}.${part({ role: "service_role", exp: Math.floor(Date.now() / 1000) + 300 })}`;
  const token = `${head}.${createHmac("sha256", jwtSecret).update(head).digest("base64url")}`;
  const res = await fetch(`${apiUrl}/realtime/v1/api/tenants/realtime-dev`, {
    method: "PATCH",
    headers: { authorization: `Bearer ${token}`, apikey: adminKey, "content-type": "application/json" },
    body: JSON.stringify({ tenant: { max_events_per_second: 10_000 } }),
  });
  if (!res.ok) throw new Error(`ローカルの Realtime の上限を変えられませんでした(HTTP ${res.status})`);
}

export default async function globalSetup() {
  const status = parseJson(cli(["status", "-o", "json"]));
  const apiUrl: string = status.API_URL;
  if (!/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(apiUrl)) {
    throw new Error("E2E のテストの利用者は、ローカルの Supabase にだけ作る");
  }
  const publishableKey: string = status.PUBLISHABLE_KEY ?? status.ANON_KEY;
  // 管理用の API には、古い形式(JWT)のキーを使う。このプロセスのメモリの中だけ
  const adminKey: string = status.SERVICE_ROLE_KEY;
  await raiseRealtimeLimit(apiUrl, status.JWT_SECRET, adminKey);

  // 前の実行の残りを消す(npm run e2e は先に db reset するが、手で playwright test だけを動かしたときのため)
  sql("delete from auth.users where email like 'e2e-%@example.com'");
  sql("delete from public.household as h where not exists (select 1 from public.member as m where m.household_id = h.id)");

  const password = `pw-${randomUUID()}`;
  const emails = {
    A1: "e2e-a1@example.com",
    A2: "e2e-a2@example.com",
    B1: "e2e-b1@example.com",
    U0: "e2e-u0@example.com",
  } as const;

  const stockEmails: Record<string, string> = {};
  for (const project of STOCK_PROJECTS) {
    for (const who of STOCK_HOUSEHOLDS.flatMap(([, members]) => members)) stockEmails[`${who}_${project}`] = `e2e-${who.toLowerCase()}-${project}@example.com`;
  }

  const ids: Record<string, string> = {};
  const create = async ([who, email]: [string, string]) => {
    const res = await fetch(`${apiUrl}/auth/v1/admin/users`, {
      method: "POST",
      headers: { "content-type": "application/json", apikey: adminKey, authorization: `Bearer ${adminKey}` },
      body: JSON.stringify({ email, password, email_confirm: true }),
    });
    if (!res.ok) throw new Error(`テストの利用者 ${who} を作れませんでした(HTTP ${res.status})`);
    ids[who] = (await res.json()).id;
  };
  const everyone = [...Object.entries(emails), ...Object.entries(stockEmails)];
  for (let i = 0; i < everyone.length; i += 6) await Promise.all(everyone.slice(i, i + 6).map(create));

  // service_role には GRANT が無いので(Data Model)、世帯とメンバーは SQL で作る。
  // CLI の起動が1回 1〜2 秒かかるので、全部を1文にまとめる(70 回に分けると約2分かかっていた)
  const households: Array<{ id: string; members: string[] }> = [];
  const household = (members: string[]) => {
    const id = randomUUID();
    households.push({ id, members });
    return id;
  };
  const householdA = household(["A1", "A2"]);
  household(["B1"]);
  for (const project of STOCK_PROJECTS) {
    for (const [key, members] of STOCK_HOUSEHOLDS) {
      process.env[`E2E_STOCK_${project}_${key}`] = household(members.map((m) => `${m}_${project}`));
      for (const m of members) process.env[`E2E_STOCK_${project}_${m}_EMAIL`] = stockEmails[`${m}_${project}`];
    }
  }
  sql(`with h as (insert into public.household (id) values ${households.map((h) => `('${h.id}')`).join(", ")} returning id)
    insert into public.member (user_id, household_id)
    select m.user_id::uuid, h.id from h join (values ${households.flatMap((h) => h.members.map((m) => `('${ids[m]}', '${h.id}')`)).join(", ")}) as m (user_id, household_id) on m.household_id::uuid = h.id`);

  process.env.E2E_SUPABASE_URL = apiUrl;
  process.env.E2E_SUPABASE_PUBLISHABLE_KEY = publishableKey;
  process.env.E2E_PASSWORD = password;
  process.env.E2E_HOUSEHOLD_A_ID = householdA;
  for (const [who, email] of Object.entries(emails)) process.env[`E2E_${who}_EMAIL`] = email;
}
