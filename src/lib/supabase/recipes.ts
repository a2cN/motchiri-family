import { getSupabase } from "./client";
import type { Cook, Ingredient, Master, PlanItem, RecipeData, RecipeInput, Tag } from "@/modules/recipes/types";

// レシピのデータの読み書き(supabase-js を呼ぶのは lib/supabase だけ)。失敗は種類だけを返し、エラーの中身は画面に出さない。
export type RecipeFailure = "name_taken" | "in_use" | "failed";
export type RecipeResult<T = null> = { ok: true; value: T } | { ok: false; reason: RecipeFailure };
export type MasterKind = "recipe_genre" | "recipe_category" | "recipe_tag";

type Reply<T> = { data: T; error: { code?: string } | null };
async function reply<T>(run: PromiseLike<Reply<T>>): Promise<RecipeResult<T>> {
  try {
    const { data, error } = await run;
    if (!error) return { ok: true, value: data };
    return { ok: false, reason: error.code === "23505" ? "name_taken" : error.code === "23503" ? "in_use" : "failed" };
  } catch {
    return { ok: false, reason: "failed" };
  }
}
const done = async (run: PromiseLike<Reply<unknown>>): Promise<RecipeResult> => {
  const r = await reply(run);
  return r.ok ? { ok: true, value: null } : r;
};

/** 全部を読む。材料などはレシピに埋め込んで取る(別々に取ると、行の上限 1000 に当たるため) */
export async function fetchRecipes(): Promise<RecipeResult<RecipeData>> {
  const db = getSupabase();
  const [genres, categories, tags, recipes, plan] = await Promise.all([
    reply(db.from("recipe_genre").select("id, name").order("created_at")),
    reply(db.from("recipe_category").select("id, name").order("created_at")),
    reply(db.from("recipe_tag").select("id, name, is_protected").order("is_protected", { ascending: false }).order("created_at")),
    reply(
      db.from("recipe")
        .select("*, recipe_ingredient(name, amount, unit, sort_order), recipe_tag_link(tag_id), recipe_note(id, noted_on, body, deleted_at, created_at), recipe_cook(id, meal_plan_item_id, cooked_on, deleted_at)")
        .is("deleted_at", null)
        .order("created_at", { ascending: false }),
    ),
    reply(db.from("meal_plan_item").select("id, recipe_id").order("sort_order")),
  ]);
  if (!genres.ok || !categories.ok || !tags.ok || !recipes.ok || !plan.ok) return { ok: false, reason: "failed" };
  const rows = recipes.value ?? [];
  const alive = new Set(rows.map((r) => r.id));
  return {
    ok: true,
    value: {
      genres: genres.value as Master[],
      categories: categories.value as Master[],
      tags: (tags.value ?? []).map((t): Tag => ({ id: t.id, name: t.name, isProtected: t.is_protected })),
      recipes: rows.map((r) => ({
        id: r.id, name: r.name, genreId: r.genre_id, categoryId: r.category_id, activeMinutes: r.active_minutes, totalMinutes: r.total_minutes,
        url: r.url, steps: r.steps,
        ingredients: [...r.recipe_ingredient].sort((a, b) => a.sort_order - b.sort_order).map(({ name, amount, unit }): Ingredient => ({ name, amount, unit })),
        tagIds: r.recipe_tag_link.map((l) => l.tag_id),
      })),
      notes: rows
        .flatMap((r) => r.recipe_note.filter((n) => !n.deleted_at).map((n) => ({ id: n.id, recipeId: r.id, notedOn: n.noted_on, body: n.body, at: n.created_at })))
        .sort((a, b) => b.notedOn.localeCompare(a.notedOn) || b.at.localeCompare(a.at))
        .map(({ id, recipeId, notedOn, body }) => ({ id, recipeId, notedOn, body })),
      cooks: rows.flatMap((r) => r.recipe_cook.filter((c) => !c.deleted_at).map((c) => ({ id: c.id, recipeId: r.id, planItemId: c.meal_plan_item_id, cookedOn: c.cooked_on }))),
      // 消したレシピは献立にも出さない(元に戻すと、献立にも戻る)
      plan: (plan.value ?? []).filter((p) => alive.has(p.recipe_id)).map((p) => ({ id: p.id, recipeId: p.recipe_id })),
    },
  };
}

export const saveRecipe = (householdId: string, id: string, r: RecipeInput) =>
  done(
    getSupabase().rpc("save_recipe", {
      p_household_id: householdId, p_id: id,
      p_recipe: { name: r.name, genre_id: r.genreId, category_id: r.categoryId, active_minutes: r.activeMinutes, total_minutes: r.totalMinutes, url: r.url, steps: r.steps },
      p_ingredients: r.ingredients, p_tag_ids: r.tagIds,
    }),
  );
const mark = (deleted: boolean) => ({ deleted_at: deleted ? new Date().toISOString() : null });
export const setRecipeDeleted = (id: string, deleted: boolean) => done(getSupabase().from("recipe").update(mark(deleted)).eq("id", id));

export const setMealPlan = (householdId: string, recipeIds: string[], keep: boolean) =>
  done(getSupabase().rpc("set_meal_plan", { p_household_id: householdId, p_recipe_ids: recipeIds, p_keep: keep }));

/** やめた献立を、同じ id で戻す。消したときに外れた「作った」もつなぎ直す */
export async function restoreMealPlan(householdId: string, plan: PlanItem[], cooks: Cook[]): Promise<RecipeResult> {
  const db = getSupabase();
  const r = await done(
    db.from("meal_plan_item").upsert(plan.map((p, n) => ({ id: p.id, household_id: householdId, recipe_id: p.recipeId, sort_order: n + 1 })), { onConflict: "id", ignoreDuplicates: true }),
  );
  if (!r.ok) return r;
  const linked = await Promise.all(cooks.map((c) => done(db.from("recipe_cook").update({ meal_plan_item_id: c.planItemId }).eq("id", c.id))));
  return linked.find((x) => !x.ok) ?? r;
}

export const addCook = (householdId: string, id: string, recipeId: string, planItemId: string | null) =>
  done(getSupabase().from("recipe_cook").insert({ id, household_id: householdId, recipe_id: recipeId, meal_plan_item_id: planItemId }));
export const setCookDeleted = (id: string, deleted: boolean) => done(getSupabase().from("recipe_cook").update(mark(deleted)).eq("id", id));

/** 返事だけが失われて押し直しても、同じ id なので2つにならない。2回めは、直した文を入れる */
export const addNote = async (householdId: string, id: string, recipeId: string, body: string): Promise<RecipeResult> => {
  const r = await done(getSupabase().from("recipe_note").insert({ id, household_id: householdId, recipe_id: recipeId, body }));
  return !r.ok && r.reason === "name_taken" ? updateNote(id, body) : r;
};
export const updateNote = (id: string, body: string) => done(getSupabase().from("recipe_note").update({ body }).eq("id", id));
export const setNoteDeleted = (id: string, deleted: boolean) => done(getSupabase().from("recipe_note").update(mark(deleted)).eq("id", id));

export const addMaster = (kind: MasterKind, householdId: string, name: string) => done(getSupabase().from(kind).insert({ household_id: householdId, name }));
export const renameMaster = (kind: MasterKind, id: string, name: string) => done(getSupabase().from(kind).update({ name }).eq("id", id));
export const deleteMaster = (kind: MasterKind, id: string) => done(getSupabase().from(kind).delete().eq("id", id));

// ---- 材料を買い物リストへ(MP-F05) ----
export type ShopTarget = {
  tabs: { id: string; name: string }[];
  items: { id: string; name: string; inStock: boolean }[];
  entries: { tabId: string; name: string; itemId: string | null }[];
};
export async function fetchShopTarget(): Promise<RecipeResult<ShopTarget>> {
  const db = getSupabase();
  const [tabs, items, entries] = await Promise.all([
    reply(db.from("shopping_tab").select("id, name").is("deleted_at", null).order("created_at")),
    reply(db.from("item").select("id, name, tracking, stock_level, item_stock(quantity)")),
    reply(db.from("shopping_list").select("tab_id, name, item_id").is("deleted_at", null)),
  ]);
  if (!tabs.ok || !items.ok || !entries.ok) return { ok: false, reason: "failed" };
  return {
    ok: true,
    value: {
      tabs: tabs.value ?? [],
      items: (items.value ?? []).map((i) => ({
        id: i.id, name: i.name,
        inStock: i.tracking === "level" ? i.stock_level !== "out" : i.item_stock.some((s) => Number(s.quantity) > 0),
      })),
      entries: (entries.value ?? []).map((e) => ({ tabId: e.tab_id, name: e.name, itemId: e.item_id })),
    },
  };
}
/** 並びは DB の trigger が一番下に付ける。押し直しで同じ id が来たら、もう入っているので足さない */
export const addToShopping = (householdId: string, tabId: string, rows: { id: string; name: string; itemId: string | null }[]) =>
  done(
    getSupabase().from("shopping_list").upsert(
      rows.map((r) => ({ id: r.id, household_id: householdId, tab_id: tabId, name: r.name, item_id: r.itemId, source: "recipe" })) as never,
      { onConflict: "id", ignoreDuplicates: true },
    ),
  );
export const removeFromShopping = (ids: string[]) => done(getSupabase().from("shopping_list").update(mark(true)).in("id", ids));
