"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { useAuth } from "@/components/auth/auth-context";
import { MSG_OFFLINE, notify } from "@/components/stock/bits";
import { StockToaster } from "@/components/stock/frame";
import { subscribeTables } from "@/lib/supabase/realtime";
import { fetchRecipes, type RecipeFailure, type RecipeResult } from "@/lib/supabase/recipes";
import type { RecipeData, RecipeFilter, ImportDraft } from "@/modules/recipes/types";

// レシピの画面のデータ。全部を1つの値で持ち、書いたあとと相手の変更の知らせで読み直す。電波があるときだけ書ける(OD-recipes-14)。
type Load = "loading" | "ready" | "error";
type Patch = (d: RecipeData) => RecipeData;
export type Act = {
  /** 同じ key の操作が終わるまで、2回めを受け付けない(queue のときは、前の操作のあとに順に送る) */
  key: string;
  queue?: boolean;
  run: () => Promise<RecipeResult>;
  /** 保存を待たずに画面を変える。失敗したら元に戻る。読み直した値に重ねるので、2回当てても同じ結果にする */
  patch?: Patch;
  /** 保存できたら画面を変える(直後の読み直しが失敗しても、保存した内容を見せる)。これも2回当てて同じ結果にする */
  commit?: Patch;
  /** 失敗の文を渡す先(既定は下の知らせ。保存のボタンがある画面は、ボタンを隠さないようにその場に出す) */
  onFail?: (message: string) => void;
  messages?: Partial<Record<RecipeFailure, string>>;
};
type RecipesValue = {
  householdId: string;
  data: RecipeData;
  load: Load;
  offline: boolean;
  reload: () => Promise<boolean>;
  act: (a: Act) => Promise<boolean>;
  /** 取り込みから編集へ渡す下書き */
  draft: ImportDraft | null;
  setDraft: (d: ImportDraft | null) => void;
  /** 一覧の絞り込み。レシピを開いて戻っても残す(評価 F15) */
  filter: RecipeFilter;
  setFilter: (f: RecipeFilter) => void;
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
  const [draft, setDraft] = useState<ImportDraft | null>(null);
  const [filter, setFilter] = useState<RecipeFilter>({ genre: null, category: null, tag: null });
  const seq = useRef(0);
  const running = useRef(new Map<string, Promise<RecipeResult>>());
  const base = useRef(EMPTY); // サーバーにある内容
  const live = useRef<Patch[]>([]); // 保存を待っている変更
  const show = useCallback(() => setData(live.current.reduce((d, p) => p(d), base.current)), []);

  const reload = useCallback(async () => {
    const mine = ++seq.current;
    const r = await fetchRecipes();
    if (mine !== seq.current) return true; // あとから始めた読み込みが勝つ
    if (r.ok) {
      base.current = r.value;
      show();
      setLoad("ready");
    } else {
      setLoad((l) => (l === "ready" ? l : "error"));
    }
    return r.ok;
  }, [show]);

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
    async ({ key, queue, run, patch, commit, messages, onFail = notify }: Act) => {
      if (!navigator.onLine) {
        onFail(MSG_OFFLINE);
        return false;
      }
      const before = running.current.get(key);
      if (before && !queue) return false;
      const sent = before ? before.then(run) : run();
      running.current.set(key, sent);
      if (patch) {
        live.current = [...live.current, patch];
        show();
      }
      const r = await sent;
      const keep = patch ?? commit;
      if (r.ok && keep) base.current = keep(base.current);
      live.current = live.current.filter((x) => x !== patch);
      if (keep) show();
      if (!r.ok) onFail(messages?.[r.reason] ?? FAILED);
      const loading = reload(); // 始めた時点で、途中の古い読み込みは捨てられる
      if (r.ok && !keep && !(await loading)) notify("保存しました。画面は、つながったときに新しくなります。");
      if (running.current.get(key) === sent) running.current.delete(key);
      return r.ok;
    },
    [reload, show],
  );

  const value = useMemo(() => ({ householdId, data, load, offline, reload, act, draft, setDraft, filter, setFilter }), [householdId, data, load, offline, reload, act, draft, filter]);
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
