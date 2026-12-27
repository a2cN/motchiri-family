"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { EmptyState, notify } from "@/components/stock/bits";
import { ListSection } from "@/components/stock/card";
import { NextIcon, PlusIcon } from "@/components/stock/icons";
import { Button, buttonVariants } from "@/components/ui/button";
import { setMealPlan, setRecipeDeleted } from "@/lib/supabase/recipes";
import { dishEmoji } from "@/modules/recipes/emoji";
import { cookStats, formatAmount } from "@/modules/recipes/logic";
import type { Recipe } from "@/modules/recipes/types";
import { todayInJst } from "@/modules/stock/dates";
import { cn } from "cn";
import { DishPic, FilterChips, MoreSheet, RecipeFrame, Sheet, SheetRow, detailHref, editHref, lastText, matches, shortDate, useCook, useGo } from "./parts";
import { NoteSheet, type NoteTarget } from "./note-sheet";
import { useRecipes } from "./provider";

const linkButton = (variant: "default" | "secondary", className?: string) => cn(buttonVariants({ variant }), "w-full", className);

/** レシピの一覧(RC-F03・F04) */
export function RecipeListView() {
  const { data, setDraft, filter: kept, setFilter } = useRecipes();
  const go = useGo();
  // 消えたジャンルなどで絞ったままにしない(画面に出ない条件で、一覧が空になる)
  const still = (list: { id: string }[], id: string | null) => (list.some((x) => x.id === id) ? id : null);
  const filter = { genre: still(data.genres, kept.genre), category: still(data.categories, kept.category), tag: still(data.tags, kept.tag) };
  const [adding, setAdding] = useState(false);
  const stats = cookStats(data.cooks);
  const shown = data.recipes.filter((r) => matches(r, filter));
  const cooked = data.plan.filter((p) => data.cooks.some((c) => c.planItemId === p.id)).length;
  const byId = new Map(data.recipes.map((r) => [r.id, r]));
  const manual = () => {
    setDraft(null);
    go("/recipes/edit/");
  };
  return (
    <RecipeFrame
      level="top"
      active="list"
      title="レシピ"
      actions={
        <>
          <button type="button" aria-label="レシピを追加" onClick={() => setAdding(true)} className="press flex size-11 items-center justify-center rounded-control outline-none focus-visible:outline-2 focus-visible:outline-ring">
            <span className="flex size-8 items-center justify-center rounded-full bg-primary text-primary-foreground">
              <PlusIcon />
            </span>
          </button>
          <MoreSheet title="レシピ" actions={[{ label: "タグを整理する", onSelect: () => go("/recipes/tags/") }, { label: "ジャンルとカテゴリ", onSelect: () => go("/recipes/masters/") }]} />
        </>
      }
    >
      {() => (
        <>
          {data.recipes.length === 0 ? (
            <EmptyState
              pic="📖"
              title="レシピはまだありません"
              action={
                <div className="grid w-64 gap-3">
                  <Link href="/recipes/import/" className={linkButton("default")}>取り込む</Link>
                  <Button type="button" variant="secondary" onClick={manual}>手で入力する</Button>
                </div>
              }
            />
          ) : (
            <>
              <FilterChips data={data} value={filter} onChange={setFilter} />
              <Link href="/recipes/plan/" className="press mt-1 flex items-center gap-3 rounded-lg bg-secondary px-4 py-3 text-foreground no-underline">
                <span className="min-w-0 flex-1">
                  <span className="block text-base font-strong">今の献立</span>
                  <span className="block type-note text-muted-foreground">{data.plan.length === 0 ? "まだありません" : `${data.plan.length}品のうち${cooked}品 作った`}</span>
                </span>
                <span aria-hidden="true" className="text-xl whitespace-nowrap">{data.plan.slice(0, 3).map((p) => dishEmoji(byId.get(p.recipeId)?.name ?? "")).join("")}</span>
                <NextIcon className="text-muted-foreground" />
              </Link>
              {shown.length === 0 && <p className="pt-6 text-sm text-muted-foreground">合うレシピがありません。絞り込みを変えてください。</p>}
              <ul aria-label="レシピの一覧" className="grid grid-cols-2 gap-x-3.5 gap-y-4.5 pt-4.5 md:grid-cols-3">
                {shown.map((r) => (
                  <li key={r.id} className="min-w-0">
                    <Link href={detailHref(r.id)} className="press block text-foreground no-underline">
                      <DishPic recipe={r} />
                      <span className="block px-0.5 pt-1.5 type-section font-strong break-words">{r.name}</span>
                      <span className="block px-0.5 text-xs text-muted-foreground">
                        {r.activeMinutes !== null && `作業${r.activeMinutes}分・`}
                        {lastText(stats.get(r.id))}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </>
          )}
          <Sheet title="レシピを追加" open={adding} onClose={() => setAdding(false)}>
            <SheetRow note="外の AI で書き起こした結果を貼る" onClick={() => go("/recipes/import/")}>取り込む</SheetRow>
            <SheetRow note="リンクと名前だけでも登録できる" onClick={manual}>手で入力する</SheetRow>
          </Sheet>
        </>
      )}
    </RecipeFrame>
  );
}

function Fact({ value, label }: { value: string; label: string }) {
  return (
    <div className="flex flex-1 flex-col-reverse rounded-field bg-muted px-1 py-2 text-center">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="text-base font-strong">{value}</dd>
    </div>
  );
}

/** レシピ1つ(RC-F01・F04・F06・F07) */
export function RecipeDetailView() {
  const id = useSearchParams().get("id");
  const { data, act, householdId, setDraft } = useRecipes();
  const { cookToday } = useCook();
  const go = useGo();
  const [note, setNote] = useState<NoteTarget | null>(null);
  const recipe = data.recipes.find((r) => r.id === id);

  const remove = async (r: Recipe) => {
    go("/recipes/");
    if (await act({ key: `recipe:${r.id}`, run: () => setRecipeDeleted(r.id, true) }))
      notify(`「${r.name}」を消しました`, { label: "元に戻す", onClick: () => void act({ key: `recipe:${r.id}`, run: () => setRecipeDeleted(r.id, false) }) });
  };
  const addToPlan = async (r: Recipe) => {
    if (data.plan.some((p) => p.recipeId === r.id)) return notify("もう献立に入っています");
    if (await act({ key: "plan", run: () => setMealPlan(householdId, [...data.plan.map((p) => p.recipeId), r.id], true) })) notify("献立に足しました");
  };

  return (
    <RecipeFrame
      backHref="/recipes/"
      active="list"
      title={recipe?.name ?? "レシピ"}
      actions={
        recipe && (
          <>
            <Button type="button" variant="ghost" size="text" onClick={() => { setDraft(null); go(editHref(recipe.id)); }}>編集</Button>
            <MoreSheet
              title={recipe.name}
              actions={[
                { label: "今日 作った", onSelect: () => cookToday(recipe, todayInJst()) },
                { label: "献立に足す", onSelect: () => void addToPlan(recipe) },
                { label: "このレシピを消す", danger: true, onSelect: () => void remove(recipe) },
              ]}
            />
          </>
        )
      }
    >
      {() => {
        if (!recipe) return <EmptyState pic="📖" title="このレシピはありません" />;
        const stat = cookStats(data.cooks).get(recipe.id);
        const labels = [data.genres.find((g) => g.id === recipe.genreId)?.name, data.categories.find((c) => c.id === recipe.categoryId)?.name, ...data.tags.filter((t) => recipe.tagIds.includes(t.id)).map((t) => t.name)].filter(Boolean);
        const steps = recipe.steps.split("\n").map((s) => s.trim()).filter(Boolean);
        const notes = data.notes.filter((n) => n.recipeId === recipe.id);
        const bare = recipe.ingredients.length === 0 && steps.length === 0;
        const min = (n: number | null) => (n === null ? "—" : `${n}分`);
        return (
          <>
            <div className="pt-2"><DishPic recipe={recipe} large /></div>
            <dl className="flex gap-2 pt-3.5">
              <Fact value={min(recipe.activeMinutes)} label="作業" />
              <Fact value={min(recipe.totalMinutes)} label="出来上がり" />
              <Fact value={stat ? shortDate(stat.last) : "—"} label="前回作った" />
              <Fact value={`${stat?.count ?? 0}回`} label="作った回数" />
            </dl>
            {labels.length > 0 && (
              <ul aria-label="分類" className="flex flex-wrap gap-1.5 pt-3">
                {labels.map((l) => <li key={l} className="rounded-segment bg-muted px-2 py-0.5 text-xs">{l}</li>)}
              </ul>
            )}
            {recipe.url && (
              <a href={recipe.url} target="_blank" rel="noreferrer" className={bare ? linkButton("default", "mt-3.5") : "press inline-flex h-11 items-center type-section font-strong text-accent-strong no-underline"}>
                元のページを開く ↗
              </a>
            )}
            {bare ? (
              <>
                <p className="pt-3.5 text-sm text-muted-foreground">材料と手順はまだありません。</p>
                <Link href={`/recipes/import/?id=${recipe.id}`} className={linkButton("secondary", "mt-3")}>外の AI で書き起こして取り込む</Link>
              </>
            ) : (
              <>
                <ListSection title="材料">
                  {recipe.ingredients.map((i, n) => (
                    <li key={n} className="flex min-h-11 items-center gap-3 border-t border-border py-1.5 first:border-t-0">
                      <span className="min-w-0 flex-1 break-words">{i.name}</span>
                      <span className="text-muted-foreground">{formatAmount(i.amount, i.unit)}</span>
                    </li>
                  ))}
                </ListSection>
                <section className="pt-3.5">
                  <h2 className="border-b border-border pb-1.5 type-section font-strong">手順</h2>
                  <ol className="list-decimal pt-1 pl-6">{steps.map((s, n) => <li key={n} className="py-1.5 break-words">{s}</li>)}</ol>
                </section>
              </>
            )}
            <ListSection title="振り返り">
              {notes.length === 0 && <li className="py-2 text-sm text-muted-foreground">まだありません。</li>}
              {notes.map((n) => (
                <li key={n.id} className="flex items-start gap-2 border-t border-border py-2 first:border-t-0">
                  <div className="min-w-0 flex-1">
                    <span className="type-note text-muted-foreground">{shortDate(n.notedOn)}</span>
                    <p className="break-words whitespace-pre-wrap">{n.body}</p>
                  </div>
                  <Button type="button" variant="ghost" size="text" aria-label={`${shortDate(n.notedOn)}の振り返りを直す`} onClick={() => setNote({ recipe, note: n })}>直す</Button>
                </li>
              ))}
            </ListSection>
            <Button type="button" variant="secondary" className="mt-2 w-full" onClick={() => setNote({ recipe, note: null })}>
              <PlusIcon />
              振り返りを書く
            </Button>
            <NoteSheet target={note} onClose={() => setNote(null)} />
          </>
        );
      }}
    </RecipeFrame>
  );
}
