"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { EmptyState, LoadingSkeleton, NativeSelect, RetryButton, StateCard, Stepper, notify } from "@/components/stock/bits";
import { BasketIcon, Pic, PlusIcon } from "@/components/stock/icons";
import { Button, buttonVariants } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { readActiveTab } from "@/lib/local/shopping-local";
import { addToShopping, fetchShopTarget, removeFromShopping, restoreMealPlan, setMealPlan, type ShopTarget } from "@/lib/supabase/recipes";
import { dishEmoji } from "@/modules/recipes/emoji";
import { cookStats, isRecentlyCooked, mergeIngredients, resizeSuggestion, suggest } from "@/modules/recipes/logic";
import type { Recipe } from "@/modules/recipes/types";
import { todayInJst } from "@/modules/stock/dates";
import { normalizeForSearch } from "@/modules/stock/supply";
import { cn } from "cn";
import { FilterChips, MoreSheet, NO_FILTER, RecipeFrame, detailHref, lastText, matches, shortDate, useCook, useGo } from "./parts";
import { NoteSheet, type NoteTarget } from "./note-sheet";
import { useRecipes } from "./provider";
import { SaveButton, useSave } from "./save";

const ROW = "flex min-h-13 items-center gap-3 border-t border-border py-1.5 first:border-t-0";
const wide = (variant: "default" | "secondary") => cn(buttonVariants({ variant }), "w-full");

/** 今の献立(MP-F01・F04) */
export function PlanView() {
  const { data, act, householdId } = useRecipes();
  const { cook, uncook, cookOf } = useCook();
  const [note, setNote] = useState<NoteTarget | null>(null);
  const rows = data.plan.flatMap((p) => {
    const recipe = data.recipes.find((r) => r.id === p.recipeId);
    return recipe ? [{ plan: p, recipe, done: cookOf(p.id) }] : [];
  });
  const today = todayInJst();
  const clear = async () => {
    // 「作った」の印ごと戻せるように、消す前の行を覚えておく(OD-recipes-19)
    const { plan } = data;
    const cooks = data.cooks.filter((c) => plan.some((p) => p.id === c.planItemId));
    if (await act({ key: "plan", run: () => setMealPlan(householdId, [], false) }))
      notify("献立をやめました", { label: "元に戻す", onClick: () => void act({ key: "plan", run: () => restoreMealPlan(householdId, plan, cooks) }) });
  };
  return (
    <RecipeFrame
      level="top"
      active="plan"
      title="献立"
      lead={rows.length > 0 ? `${rows.length}品のうち${rows.filter((r) => r.done).length}品 作った` : undefined}
      actions={rows.length > 0 && <MoreSheet title="献立" actions={[{ label: "献立をやめる", danger: true, onSelect: () => void clear() }]} />}
    >
      {() =>
        rows.length === 0 ? (
          <EmptyState
            pic="🍱"
            title="献立はまだありません"
            action={
              <div className="grid w-64 gap-3">
                <Link href="/recipes/suggest/" className={wide("default")}>おすすめから組む</Link>
                <Link href="/recipes/pick/" className={wide("secondary")}>自分で選ぶ</Link>
              </div>
            }
          >
            何品作るかを入れると、おすすめを出します。
          </EmptyState>
        ) : (
          <>
            <ul aria-label="献立の品" className="pt-1">
              {rows.map(({ plan, recipe, done }) => (
                <li key={plan.id} className="flex min-h-13 items-center border-t border-border first:border-t-0">
                  <label className="-ml-3 flex size-11 shrink-0 items-center justify-center">
                    <Checkbox aria-label={`${recipe.name}を作った`} checked={!!done} onCheckedChange={() => void (done ? uncook(done.id, recipe.id) : cook(recipe, plan.id, today))} />
                  </label>
                  <Link href={detailHref(recipe.id)} className="press flex min-h-11 min-w-0 flex-1 items-center gap-2.5 text-foreground no-underline">
                    <Pic>{dishEmoji(recipe.name)}</Pic>
                    <span className="min-w-0 flex-1">
                      <span className={cn("block break-words", done && "text-muted-foreground line-through")}>{recipe.name}</span>
                      {done && <span className="block type-note text-muted-foreground">{done.cookedOn === today ? "今日" : shortDate(done.cookedOn)} 作った</span>}
                    </span>
                  </Link>
                  {done && <Button type="button" variant="ghost" size="text" aria-label={`${recipe.name}の振り返りを書く`} onClick={() => setNote({ recipe, note: null })}>振り返り</Button>}
                </li>
              ))}
            </ul>
            <div className="grid gap-3 pt-4">
              <Link href="/recipes/to-shop/" className={wide("default")}><BasketIcon className="size-5" />材料を買い物リストへ</Link>
              <Link href="/recipes/pick/" className={wide("secondary")}><PlusIcon />レシピを足す</Link>
              <Link href="/recipes/suggest/" className={wide("secondary")}>献立を組み直す</Link>
            </div>
            <NoteSheet target={note} onClose={() => setNote(null)} />
          </>
        )
      }
    </RecipeFrame>
  );
}

/** おすすめ(MP-F02)。「この内容で献立にする」まで、今の献立は変わらない(OD-recipes-13) */
export function SuggestView() {
  return <RecipeFrame backHref="/recipes/plan/" active="plan" title="おすすめ">{() => <SuggestBody />}</RecipeFrame>;
}
const MAX_DISHES = 20;
function SuggestBody() {
  const { data, householdId } = useRecipes();
  const { save, saving, error } = useSave();
  const go = useGo();
  const vegTagId = data.tags.find((t) => t.isProtected)?.id ?? null;
  const today = todayInJst();
  const from = { recipes: data.recipes, cooks: data.cooks, vegTagId, today };
  const pickFor = (count: number) => suggest({ ...from, count }).map((r) => r.id);
  const [count, setCount] = useState(5);
  const [ids, setIds] = useState(() => pickFor(5));
  const [removed, setRemoved] = useState<string[]>([]);
  const resize = (n: number) => {
    setCount(n);
    setIds(resizeSuggestion({ ...from, ids, removed, count: n }));
  };
  const redo = () => {
    setIds(pickFor(count));
    setRemoved([]);
  };
  const stats = cookStats(data.cooks);
  const offered = data.recipes.filter((r) => !isRecentlyCooked(stats.get(r.id)?.last, today)).length; // 出せる品の数
  const rows = ids.flatMap((id) => data.recipes.find((r) => r.id === id) ?? []);
  const noVeg = offered > 0 && !rows.some((r) => vegTagId && r.tagIds.includes(vegTagId));
  const decide = async () => {
    if (await save({ key: "plan", run: () => setMealPlan(householdId, rows.map((r) => r.id), false) })) go("/recipes/plan/");
  };
  return (
    <>
      <div className="flex min-h-13 items-center justify-between">
        <span>作る品数</span>
        <Stepper text={`${count}品`} live minusLabel="品数を減らす" plusLabel="品数を増やす" minusDisabled={saving || count <= 1} plusDisabled={saving || count >= MAX_DISHES} onStep={(d) => count + d >= 1 && count + d <= MAX_DISHES && resize(count + d)} />
      </div>
      <p className="type-note text-muted-foreground">30日以内に作ったものは外しています。野菜たっぷりを1品以上入れます。</p>
      {offered < count && (
        <p role="status" className="pt-2 text-sm text-warn-foreground">
          {offered === 0 ? "条件に合うレシピがありません。" : `条件に合うレシピが${offered}品しかないので、${offered}品だけ出しています。`}献立の「{data.plan.length > 0 ? "レシピを足す" : "自分で選ぶ"}」で、自分で選べます。
        </p>
      )}
      {noVeg && <p role="status" className="pt-2 text-sm text-warn-foreground">野菜たっぷりのレシピが入っていません。</p>}
      <ul aria-label="おすすめの品" className="pt-1">
        {rows.map((r) => (
          <li key={r.id} className={ROW}>
            <Pic>{dishEmoji(r.name)}</Pic>
            <span className="min-w-0 flex-1 break-words">
              {r.name}
              <span className="block type-note text-muted-foreground">
                {lastText(stats.get(r.id))}
                {vegTagId && r.tagIds.includes(vegTagId) && "・野菜たっぷり"}
              </span>
            </span>
            <Button type="button" variant="ghost" size="text" aria-label={`${r.name}を外す`} disabled={saving} onClick={() => { setIds(ids.filter((x) => x !== r.id)); setRemoved([...removed, r.id]); }}>外す</Button>
          </li>
        ))}
      </ul>
      <div className="grid gap-3 pt-4">
        {rows.length > 0 && <SaveButton saving={saving} error={error} onClick={() => void decide()}>この内容で献立にする</SaveButton>}
        {offered > 0 && <Button type="button" variant="secondary" disabled={saving} onClick={redo}>選び直す</Button>}
      </div>
      {data.plan.length > 0 && rows.length > 0 && <p className="pt-2.5 type-note text-muted-foreground">「献立にする」を押すまで、今の献立は変わりません。</p>}
    </>
  );
}

/** 自分で選ぶ(MP-F03) */
export function PickView() {
  return <RecipeFrame backHref="/recipes/plan/" active="plan" title="レシピを足す">{() => <PickBody />}</RecipeFrame>;
}
function PickBody() {
  const { data, householdId } = useRecipes();
  const { save, saving, error } = useSave();
  const go = useGo();
  const [filter, setFilter] = useState(NO_FILTER);
  const [ids, setIds] = useState(() => data.plan.map((p) => p.recipeId));
  const stats = cookStats(data.cooks);
  const toggle = (r: Recipe) => setIds(ids.includes(r.id) ? ids.filter((x) => x !== r.id) : [...ids, r.id]);
  const decide = async () => {
    if (await save({ key: "plan", run: () => setMealPlan(householdId, ids, true) })) go("/recipes/plan/");
  };
  const shown = data.recipes.filter((r) => matches(r, filter));
  if (data.recipes.length === 0) return <EmptyState pic="📖" title="レシピはまだありません" action={<Link href="/recipes/import/" className={wide("default")}>取り込む</Link>} />;
  return (
    <>
      <FilterChips data={data} value={filter} onChange={setFilter} />
      {shown.length === 0 && <p className="pt-6 text-sm text-muted-foreground">合うレシピがありません。絞り込みを変えてください。</p>}
      <ul aria-label="レシピを選ぶ" className="pt-1">
        {shown.map((r) => (
          <li key={r.id} className="border-t border-border first:border-t-0">
            <label className="press flex min-h-13 items-center gap-3 py-1.5">
              <Checkbox aria-label={r.name} checked={ids.includes(r.id)} disabled={saving} onCheckedChange={() => toggle(r)} />
              <Pic>{dishEmoji(r.name)}</Pic>
              <span className="min-w-0 flex-1 break-words">
                {r.name}
                <span className="block type-note text-muted-foreground">{lastText(stats.get(r.id))}</span>
              </span>
            </label>
          </li>
        ))}
      </ul>
      <SaveButton className="mt-4" saving={saving} error={error} onClick={() => void decide()}>決める({ids.length}品)</SaveButton>
    </>
  );
}

/** 材料を買い物リストへ(MP-F05、OD-recipes-05・11) */
export function ToShopView() {
  return <RecipeFrame backHref="/recipes/plan/" active="plan" title="材料を買い物へ">{() => <ToShopLoader />}</RecipeFrame>;
}
type Target = ShopTarget & { firstTab: string | null };
function ToShopLoader() {
  const [state, setState] = useState<Target | "loading" | "error">("loading");
  const [nonce, setNonce] = useState(0);
  const { offline } = useRecipes();
  const failed = state === "error";
  // 電波が戻ったら、読み直す(評価 F23)
  useEffect(() => {
    if (!failed) return;
    const again = () => {
      setState("loading");
      setNonce((n) => n + 1);
    };
    window.addEventListener("online", again);
    return () => window.removeEventListener("online", again);
  }, [failed]);
  useEffect(() => {
    let live = true;
    void Promise.all([fetchShopTarget(), readActiveTab()]).then(([r, active]) => {
      if (!live) return;
      setState(r.ok ? { ...r.value, firstTab: r.value.tabs.find((t) => t.id === active)?.id ?? r.value.tabs[0]?.id ?? null } : "error");
    });
    return () => {
      live = false;
    };
  }, [nonce]);
  if (state === "loading") return <LoadingSkeleton />;
  // 圏外のときは、上の「電波がありません」の1枚だけにする
  if (state === "error" && offline) return null;
  if (state === "error")
    return <StateCard title="つながりませんでした" className="mt-4" action={<RetryButton onClick={() => { setState("loading"); setNonce(nonce + 1); }} />}>買い物リストを読み込めませんでした。</StateCard>;
  return <ToShopBody target={state} />;
}
function ToShopBody({ target }: { target: Target }) {
  const { data, act, householdId } = useRecipes();
  const { save, saving, error } = useSave();
  const go = useGo();
  const key = (s: string) => normalizeForSearch(s.trim());
  const [rows] = useState(() => {
    const waiting = data.plan.filter((p) => !data.cooks.some((c) => c.planItemId === p.id)).flatMap((p) => data.recipes.find((r) => r.id === p.recipeId) ?? []);
    return mergeIngredients(waiting).map((m) => ({ ...m, item: target.items.find((i) => key(i.name) === key(m.name)) ?? null, ids: new Map(target.tabs.map((t) => [t.id, crypto.randomUUID()])) })); // ids: 押し直しても2つ入らない
  });
  const [picked, setPicked] = useState(() => new Set(rows.filter((r) => !r.item?.inStock).map((r) => r.name)));
  const [tabId, setTabId] = useState(target.firstTab);

  if (rows.length === 0) return <EmptyState pic="🧺" title="入れる材料がありません">まだ作っていない品に、材料が登録されていません。</EmptyState>;
  if (tabId === null) return <EmptyState pic="🧺" title="買い物リストはありません" action={<Link href="/stock/shopping-list/" className={wide("default")}>リストを作る</Link>} />;

  const listed = (r: (typeof rows)[number]) => target.entries.some((e) => e.tabId === tabId && ((r.item && e.itemId === r.item.id) || key(e.name) === key(r.name)));
  const adding = rows.filter((r) => picked.has(r.name) && !listed(r));
  const add = async () => {
    const entries = adding.map((r) => ({ id: r.ids.get(tabId)!, name: r.item?.name ?? r.name, itemId: r.item?.id ?? null }));
    if (await save({ key: "shop", run: () => addToShopping(householdId, tabId, entries) })) go("/recipes/plan/");
    else return;
    notify(`「${target.tabs.find((t) => t.id === tabId)?.name}」に${entries.length}件入れました`, {
      label: "元に戻す",
      onClick: () => void act({ key: "shop", run: () => removeFromShopping(entries.map((e) => e.id)) }),
    });
  };
  return (
    <>
      <p className="type-note text-muted-foreground">まだ作っていない品の材料です。在庫にある物は、外してあります。</p>
      <div className="flex min-h-13 items-center justify-between gap-3 border-b border-border">
        <label htmlFor="to-shop-tab" className="shrink-0">入れるリスト</label>
        <NativeSelect id="to-shop-tab" value={tabId} disabled={saving} onChange={(e) => setTabId(e.target.value)}>
          {target.tabs.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
        </NativeSelect>
      </div>
      <ul aria-label="入れる材料">
        {rows.map((r) => {
          const already = listed(r);
          return (
            <li key={r.name} className="border-t border-border first:border-t-0">
              <label className={cn("flex min-h-13 items-center gap-3 py-1.5", !already && "press")}>
                <Checkbox
                  aria-label={r.name}
                  disabled={already || saving}
                  checked={already || picked.has(r.name)}
                  onCheckedChange={(on) => setPicked((s) => { const n = new Set(s); if (on) n.add(r.name); else n.delete(r.name); return n; })}
                />
                <span className="min-w-0 flex-1 break-words">
                  {r.name}
                  {(already || r.item?.inStock) && <span className="ml-2 rounded-segment bg-muted px-2 py-0.5 text-xs text-muted-foreground">{already ? "リストにある" : "在庫あり"}</span>}
                </span>
                <span className="max-w-2/5 text-right text-sm break-words text-muted-foreground">{r.amounts}</span>
              </label>
            </li>
          );
        })}
      </ul>
      <SaveButton className="mt-4" saving={saving} error={error} disabled={adding.length === 0} onClick={() => void add()}>{adding.length}件を入れる</SaveButton>
    </>
  );
}
