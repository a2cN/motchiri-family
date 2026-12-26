import { expect, type Page, type TestInfo } from "@playwright/test";
import { loginWith } from "./auth-helpers";
import { sql } from "./db";
import { stockHousehold, stockWho } from "./stock-helpers";

// やることと覚書の E2E の共通部品。今日 = 2026-12-26(土)。データは承認済みのモック(docs/design/chores/)と同じ架空のもの。
export type ChoreSuite = "chores" | "cshots";

const CHORES: Array<[name: string, due: string | null, interval: [number, string] | null, last: string[]]> = [
  ["換気扇の掃除", "2026-12-20", [3, "month"], ["2026-09-20", "2026-06-14", "2026-03-08"]],
  ["布団干し", "2026-12-26", [2, "week"], ["2026-12-12"]],
  ["浄水カートリッジの交換", "2027-01-15", [3, "month"], ["2026-10-15"]],
  ["エアコンのフィルター掃除", "2027-01-31", [3, "month"], ["2026-11-01"]],
  ["火災警報器の点検", "2027-06-05", null, []],
  ["防災リュックの中身の確認", "2027-09-01", [1, "year"], ["2026-09-01"]],
  ["カーテンの洗濯", null, null, ["2026-05-03"]],
  ["排水口の洗浄", null, null, []],
];
const NOTES: Array<[title: string, body: string, updated: string, archived: string | null]> = [
  ["地震が起きたら", "集合場所は近くの公園。連絡がつかなければ災害用伝言ダイヤル 171。ブレーカーを落としてから出る。", "2026-12-24", null],
  ["防災グッズの状況", "水 2L×12本(2028年まで)。\n簡易トイレ 30回分。\n電池が足りない。", "2026-12-10", null],
  ["クローゼット上の棚を整理したい", "使っていない箱が多い。春までに中身を見て分ける。", "2026-11-22", null],
  ["粗大ごみの出し方", "電話かネットで申し込み、シールはコンビニで買う。", "2026-11-03", null],
  ["扇風機をしまう場所を決める", "", "2026-10-30", "2026-10-30"],
  ["年賀状をやめる連絡", "", "2026-01-12", "2026-01-12"],
];
const q = (s: string | null) => (s === null ? "null" : `'${s.replace(/'/g, "''")}'`);
const at = (day: string) => `timestamptz '${day} 12:00:00+09'`;

export function resetChores(household: string) {
  sql(`do $$ begin delete from public.chore where household_id = '${household}'; delete from public.note where household_id = '${household}'; end $$`);
}
export function seedChores(household: string) {
  const chores = CHORES.map(
    ([name, due, interval, last], n) => `
    insert into public.chore (household_id, name, due_on, interval_count, interval_unit, created_at)
      values ('${household}', ${q(name)}, ${q(due)}, ${interval?.[0] ?? "null"}, ${q(interval?.[1] ?? null)}, ${at("2026-01-01")} + ${n} * interval '1 second') returning id into c;
    ${last.map((d) => `insert into public.chore_log (household_id, chore_id, done_on) values ('${household}', c, '${d}');`).join("\n")}`,
  );
  // 更新時刻は insert のときだけ、入れた値がそのまま残る(trigger は update だけ)
  const notes = NOTES.map(([title, body, updated, archived]) => `insert into public.note (household_id, title, body, updated_at, archived_at) values ('${household}', ${q(title)}, ${q(body)}, ${at(updated)}, ${archived ? at(archived) : "null"});`);
  sql(`do $$ declare c uuid; begin ${chores.join("\n")} ${notes.join("\n")} end $$`);
}

export async function openChores(page: Page, info: TestInfo, who: 1 | 2 = 1, suite: ChoreSuite = "chores") {
  await page.clock.setFixedTime(new Date("2026-12-26T12:00:00+09:00"));
  await loginWith(page, stockWho(info, who, suite));
  await page.goto("chores/");
  await expect(page.locator("h1")).toHaveText("やること");
}

export const choreHousehold = (info: TestInfo, suite: ChoreSuite = "chores") => stockHousehold(info, suite);
export const choreId = (h: string, name: string) => String(sql(`select id from public.chore where household_id = '${h}' and name = ${q(name)}`)[0].id);
export const noteId = (h: string, title: string) => String(sql(`select id from public.note where household_id = '${h}' and title = ${q(title)}`)[0].id);
export const dbChore = (h: string, name: string) => sql(`select due_on::text, interval_count, interval_unit from public.chore where household_id = '${h}' and name = ${q(name)}`)[0];
export const dbLogs = (h: string, name: string) =>
  sql(`select l.done_on::text as d from public.chore_log as l join public.chore as c on c.id = l.chore_id where c.household_id = '${h}' and c.name = ${q(name)} order by 1 desc`).map((r) => r.d);
export const choreRow = (page: Page, name: string) => page.locator("main li", { hasText: name });
export const doneButton = (page: Page, name: string) => page.getByRole("button", { name: `${name}をやった`, exact: true });
/** 一覧の名前を、上から順に */
export const choreNames = async (page: Page) => (await page.getByRole("button", { name: /をやった$/ }).evaluateAll((els) => els.map((e) => e.getAttribute("aria-label")!.replace(/をやった$/, ""))));
