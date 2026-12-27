// レシピの画面の型(語彙は要件定義 §1)。
export type Master = { id: string; name: string };
export type Tag = Master & { isProtected: boolean };
export type Ingredient = { name: string; amount: string; unit: string };
export type Recipe = {
  id: string;
  name: string;
  genreId: string | null;
  categoryId: string | null;
  activeMinutes: number | null;
  totalMinutes: number | null;
  url: string;
  steps: string;
  ingredients: Ingredient[];
  tagIds: string[];
};
export type Note = { id: string; recipeId: string; notedOn: string; body: string };
export type Cook = { id: string; recipeId: string; planItemId: string | null; cookedOn: string };
export type PlanItem = { id: string; recipeId: string };
export type RecipeData = {
  genres: Master[];
  categories: Master[];
  tags: Tag[];
  recipes: Recipe[];
  notes: Note[];
  cooks: Cook[];
  plan: PlanItem[];
};
export type RecipeInput = Omit<Recipe, "id">;
export const EMPTY_INPUT: RecipeInput = {
  name: "", genreId: null, categoryId: null, activeMinutes: null, totalMinutes: null, url: "", steps: "", ingredients: [], tagIds: [],
};

/** 取り込んだ内容(保存前)。recipeId は、もうあるレシピに取り込むとき。source は貼った文(戻ったときに残す) */
export type RecipeFilter = { genre: string | null; category: string | null; tag: string | null };
/** 取り込んだ中の、登録に無い名前 */
export type Missing = { kind: "genre" | "category" | "tag"; name: string };
export type ImportDraft = { recipeId: string | null; input: RecipeInput; missing: Missing[]; dropped: string[]; source: string };
