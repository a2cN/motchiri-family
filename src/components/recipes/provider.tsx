"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { useAuth } from "@/components/auth/auth-context";
import { MSG_OFFLINE, notify } from "@/components/stock/bits";
import { StockToaster } from "@/components/stock/frame";
import { subscribeTables } from "@/lib/supabase/realtime";
import { fetchRecipes, type RecipeFailure, type RecipeResult } from "@/lib/supabase/recipes";
import type { RecipeData, RecipeInput } from "@/modules/recipes/types";

// レシピの画面のデータ。全部を1つの値で持ち、書いたあとと相手の変更の知らせで読み直す。電波があるときだけ書ける(OD-recipes-14)。
type Load = "loading" | "ready" | "error";
type Act = {
  /** 同じ key の操作が終わるまで、2回めを受け付けない */
  key: string;
  run: () => Promise<RecipeResult>;
  /** 保存を待たずに画面を変える */
  patch?: (d: RecipeData) => RecipeData;
  messages?: Partial<Record<RecipeFailure, string>>;
};
type RecipesValue = {
  householdId: string;
  data: RecipeData;
  load: Load;
  offline: boolean;
  reload: () => Promise<void>;
  act: (a: Act) => Promise<boolean>;
  /** 取り込みから編集へ渡す下書き */
  draft: RecipeInput | null;
  setDraft: (d: RecipeInput | null) => void;
};

const TABLES = ["recipe_genre", "recipe_category", "recipe_tag", "recipe", "recipe_ingredient", "recipe_tag_link", "recipe_note", "recipe_cook", "meal_plan_item"];
const EMPTY: RecipeData = { genres: [], categories: [], tags: [], recipes: [], notes: [], cooks: [], plan: [] };
const FAILED = "保存できませんでした。電波のよい場所で、もう一度お試しください。";
const RecipesContext = createContext<RecipesValue | null>(null);

export function RecipesProvider({ children }: { children: React.ReactNode }) {
  const householdId = useAuth().householdId ?? "";
  const [data, setData] = useState<RecipeData>(EMPTY);
  const [load, setLoad] = useState<Load>("loading");
  const [offline, setOffline] = useState(false);
  const [draft, setDraft] = useState<RecipeInput | null>(null);
  const seq = useRef(0);
  const running = useRef(new Set<string>());

  const reload = useCallback(async () => {
    const mine = ++seq.current;
    const r = await fetchRecipes();
    if (mine !== seq.current) return; // あとから始めた読み込みが勝つ
    if (r.ok) {
      setData(r.value);
      setLoad("ready");
    } else {
      setLoad((l) => (l === "ready" ? l : "error"));
    }
  }, []);

  useEffect(() => {
    if (!householdId) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const soon = () => {
      clearTimeout(timer);
      timer = setTimeout(() => void reload(), 150);
    };
    const net = () => {
      setOffline(!navigator.onLine);
      if (navigator.onLine) soon();
    };
    net();
    const off = subscribeTables(householdId, TABLES, soon, (s) => s === "subscribed" && soon());
    window.addEventListener("online", net);
    window.addEventListener("offline", net);
    return () => {
      clearTimeout(timer);
      off();
      window.removeEventListener("online", net);
      window.removeEventListener("offline", net);
    };
  }, [householdId, reload]);

  const act = useCallback(
    async ({ key, run, patch, messages }: Act) => {
      if (!navigator.onLine) {
        notify(MSG_OFFLINE);
        return false;
      }
      if (running.current.has(key)) return false;
      running.current.add(key);
      seq.current++; // 途中の読み込みの古い結果で、先に変えた画面を戻さない
      if (patch) setData(patch);
      const r = await run();
      if (!r.ok) notify(messages?.[r.reason] ?? FAILED);
      await reload();
      running.current.delete(key);
      return r.ok;
    },
    [reload],
  );

  const value = useMemo(() => ({ householdId, data, load, offline, reload, act, draft, setDraft }), [householdId, data, load, offline, reload, act, draft]);
  return (
    <RecipesContext.Provider value={value}>
      {children}
      <StockToaster />
    </RecipesContext.Provider>
  );
}

export function useRecipes(): RecipesValue {
  const v = useContext(RecipesContext);
  if (!v) throw new Error("useRecipes は RecipesProvider の中でだけ使える");
  return v;
}
