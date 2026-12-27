// 画面に依らない決まり。
import { normalizeForSearch } from "@/modules/stock/supply";
import type { Cook, Recipe } from "./types";

export type CookStat = { count: number; last: string };

export function cookStats(cooks: Cook[]): Map<string, CookStat> {
  const out = new Map<string, CookStat>();
  for (const c of cooks) {
    const s = out.get(c.recipeId);
    out.set(c.recipeId, { count: (s?.count ?? 0) + 1, last: s && s.last > c.cookedOn ? s.last : c.cookedOn });
  }
  return out;
}

const DAY = 86_400_000;
/** 作ってから30日以内(OD-recipes-02)。日付は YYYY-MM-DD */
export function isRecentlyCooked(last: string | null | undefined, today: string): boolean {
  return !!last && (Date.parse(today) - Date.parse(last)) / DAY <= 30;
}

function shuffled<T>(list: T[], random: () => number): T[] {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** おすすめ。足りなければ、ある分だけ返す(OD-recipes-13) */
export function suggest({ recipes, cooks, vegTagId, count, today, random = Math.random }: {
  recipes: Recipe[]; cooks: Cook[]; vegTagId: string | null; count: number; today: string; random?: () => number;
}): Recipe[] {
  const stats = cookStats(cooks);
  const pool = shuffled(recipes.filter((r) => !isRecentlyCooked(stats.get(r.id)?.last, today)), random);
  const veg = vegTagId ? pool.find((r) => r.tagIds.includes(vegTagId)) : undefined;
  const rest = pool.filter((r) => r !== veg);
  return (veg ? [veg, ...rest] : rest).slice(0, count);
}

/** 品数を変える。今の品は残し、差だけを足すか、後ろから外す(OD-recipes-20)。自分で外した品は、ほかが無いときだけ足す */
export function resizeSuggestion({ ids, removed, count, ...rest }: Parameters<typeof suggest>[0] & { ids: string[]; removed: string[] }): string[] {
  const { recipes, vegTagId } = rest;
  const isVeg = (id: string) => !!vegTagId && !!recipes.find((r) => r.id === id)?.tagIds.includes(vegTagId);
  const out = [...ids];
  while (out.length > count) {
    // 最後の1つの野菜たっぷりは残す
    const only = out.filter(isVeg).length === 1;
    const at = out.findLastIndex((id) => !(only && isVeg(id)));
    out.splice(at < 0 ? out.length - 1 : at, 1);
  }
  const from = (list: Recipe[]) => suggest({ ...rest, recipes: list, vegTagId: out.some(isVeg) ? null : vegTagId, count: list.length }).map((r) => r.id);
  const more = [...from(recipes.filter((r) => !out.includes(r.id) && !removed.includes(r.id))), ...from(recipes.filter((r) => !out.includes(r.id) && removed.includes(r.id)))];
  return [...out, ...more.slice(0, count - out.length)];
}

export type MergedIngredient = { name: string; amounts: string };

/** 同じ名前の材料をまとめる。量・単位の計算はしない(MP-F05) */
export function mergeIngredients(recipes: Recipe[]): MergedIngredient[] {
  const out = new Map<string, { name: string; amounts: string[] }>();
  for (const r of recipes) {
    for (const i of r.ingredients) {
      const key = normalizeForSearch(i.name.trim());
      const row = out.get(key) ?? { name: i.name.trim(), amounts: [] };
      if (i.amount || i.unit) row.amounts.push(formatAmount(i.amount, i.unit));
      out.set(key, row);
    }
  }
  return [...out.values()].map((x) => ({ name: x.name, amounts: x.amounts.join(" ＋ ") }));
}

/** 「大さじ」のように単位が前に来る語は前に置く */
export function formatAmount(amount: string, unit: string): string {
  return /^(大さじ|小さじ|カップ)$/.test(unit) ? `${unit}${amount}` : `${amount}${unit}`;
}
