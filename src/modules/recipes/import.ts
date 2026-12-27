// 外の AI が返す JSON を読む。指示文は1つを正とする(OD-recipes-07): 下の IMPORT_PROMPT。
import type { Ingredient } from "./types";

export const IMPORT_PROMPT = `次のレシピを、下の形の JSON だけにして返してください。説明の文は要りません。
{
  "name": "料理の名前",
  "genre": "和食・洋食など",
  "category": "主菜・副菜・汁物など",
  "tags": [],
  "active_minutes": 手を動かす時間(分。分からなければ推定),
  "total_minutes": 出来上がりまでの時間(分。分からなければ推定),
  "url": "元のページの URL(無ければ空)",
  "ingredients": [{ "name": "品名", "amount": "分量の数", "unit": "単位" }],
  "steps": ["手順を1つずつ"]
}
品名には分量や下ごしらえを入れないでください。「大さじ2」は amount が "2"、unit が "大さじ" です。

レシピ:
`;

export type Imported = {
  name: string; genre: string; category: string; tags: string[]; activeMinutes: number | null; totalMinutes: number | null;
  url: string; ingredients: Ingredient[]; steps: string;
};

const text = (v: unknown, max: number) => (typeof v === "string" || typeof v === "number" ? String(v).trim().slice(0, max) : "");
const minutes = (v: unknown) => {
  const n = typeof v === "string" && v.trim() !== "" ? Number(v) : v;
  return typeof n === "number" && Number.isInteger(n) && n >= 0 && n <= 100_000 ? n : null;
};
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);

export function parseImport(source: string): Imported | null {
  let raw: Record<string, unknown>;
  try {
    raw = JSON.parse(source.slice(source.indexOf("{"), source.lastIndexOf("}") + 1));
  } catch {
    return null;
  }
  if (typeof raw !== "object" || raw === null) return null;
  const url = text(raw.url, 2000);
  const result = {
    name: text(raw.name, 100),
    genre: text(raw.genre, 40),
    category: text(raw.category, 40),
    tags: list(raw.tags).map((t) => text(t, 40)).filter(Boolean),
    activeMinutes: minutes(raw.active_minutes),
    totalMinutes: minutes(raw.total_minutes),
    url: /^https?:\/\//i.test(url) ? url : "",
    ingredients: list(raw.ingredients)
      .map((x) => x as Record<string, unknown>)
      .map((x) => ({ name: text(x?.name, 100), amount: text(x?.amount, 20), unit: text(x?.unit, 20) }))
      .filter((x) => x.name),
    steps: Array.isArray(raw.steps) ? raw.steps.map((s) => text(s, Infinity)).filter(Boolean).join("\n") : text(raw.steps, Infinity), // 長すぎるときは、保存のときに知らせる
  };
  // 名前が無くても、材料か手順が読めれば編集画面で足してもらう
  return result.name || result.ingredients.length > 0 || result.steps ? result : null;
}
