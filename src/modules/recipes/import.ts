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
  /** 返事に値があるのに読めなかった項目(評価 F8) */
  dropped: string[];
};

const text = (v: unknown, max: number) => (typeof v === "string" || typeof v === "number" ? String(v).trim().slice(0, max) : "");
const minutes = (v: unknown) => {
  const n = typeof v === "string" && v.trim() !== "" ? Number(v) : v;
  return typeof n === "number" && Number.isInteger(n) && n >= 0 && n <= 100_000 ? n : null;
};
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);

/** 行の先頭の番号や「・」を取る。「1.5倍」「1、2分」のような文の数は残す(評価 F19) */
export const stripMarker = (line: string) => line.replace(/^\s*(?:[0-9０-９]{1,2}\s*(?:[.．、:：](?![\s]*[0-9０-９])|[)）])|[①-⑳]|[・•●▪‣]|[-*](?=\s))\s*/, "");

/** 読めなかったときの案内。直し方が分かる文にする(評価 F9) */
export function importProblem(source: string): string {
  const body = source.slice(source.indexOf("{"));
  if (!source.includes("{")) return "AI の返事の { から } までを貼ってください。";
  let depth = 0;
  let objects = 0;
  let quoted = false;
  for (let i = 0; i < body.length; i++) {
    const c = body[i];
    if (quoted) {
      if (c === "\\") i++;
      else if (c === '"') quoted = false;
    } else if (c === '"') quoted = true;
    else if (c === "{" && depth++ === 0) objects++;
    else if (c === "}") depth--;
  }
  if (objects > 1) return "2品以上が入っているようです。1品ずつ貼ってください。";
  if (depth > 0) return "返事が途中で切れているようです。AI に、最後まで返してもらってください。";
  try {
    JSON.parse(body.slice(0, body.lastIndexOf("}") + 1));
  } catch {
    return "形がくずれていて読めません。AI に「指示どおりの JSON だけで、もう一度返して」と頼んでください。";
  }
  return "料理の名前・材料・手順が見つかりません。指示文と一緒に、レシピの文章も貼ったか確かめてください。";
}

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
    steps: (Array.isArray(raw.steps) ? raw.steps.map((s) => text(s, Infinity)) : text(raw.steps, Infinity).split(/\r?\n/)).map(stripMarker).filter(Boolean).join("\n"), // 長すぎるときは、保存のときに知らせる
    dropped: [] as string[],
  };
  const given = (v: unknown) => v !== undefined && v !== null && v !== "" && !(Array.isArray(v) && v.length === 0);
  result.dropped = [
    given(raw.ingredients) && result.ingredients.length === 0 ? "材料" : "",
    given(raw.steps) && !result.steps ? "手順" : "",
    given(raw.active_minutes) && result.activeMinutes === null ? "作業の時間" : "",
    given(raw.total_minutes) && result.totalMinutes === null ? "出来上がりの時間" : "",
    url && !result.url ? "リンク" : "",
  ].filter(Boolean);
  // 名前が無くても、材料か手順が読めれば編集画面で足してもらう
  return result.name || result.ingredients.length > 0 || result.steps ? result : null;
}
