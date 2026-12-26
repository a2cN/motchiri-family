"use client";

import { useSearchParams } from "next/navigation";
import { useLayoutEffect, useRef, useState } from "react";
import { EmptyState, Field, NativeSelect, notify } from "@/components/stock/bits";
import { Group, GroupSection } from "@/components/stock/card";
import { PlusIcon } from "@/components/stock/icons";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Toggle } from "@/components/ui/toggle";
import { addMaster, deleteMaster, renameMaster, saveRecipe, type MasterKind } from "@/lib/supabase/recipes";
import { IMPORT_PROMPT, parseImport, type Imported } from "@/modules/recipes/import";
import { EMPTY_INPUT, type Master, type Recipe, type RecipeData, type RecipeInput } from "@/modules/recipes/types";
import { RecipeFrame, detailHref, editHref, importHref, useGo } from "./parts";
import { useRecipes } from "./provider";

// ---- 編集(RC-F01) ----
export function RecipeEditView() {
  const id = useSearchParams().get("id");
  const { data, draft } = useRecipes();
  const recipe = id ? data.recipes.find((r) => r.id === id) : undefined;
  const imported = draft?.recipeId === id ? draft : null;
  return (
    <RecipeFrame
      backHref={imported ? importHref(id) : recipe ? detailHref(recipe.id) : "/recipes/"} active="list" surface="grouped"
      title={recipe ? "レシピの編集" : "レシピの登録"}
      lead={imported ? "取り込んだ内容です。まだ保存していません。空いている所や違う所を直して、保存してください。" : undefined}
    >
      {() => (id && !recipe ? <EmptyState pic="📖" title="このレシピはありません" /> : <EditForm key={id ?? "new"} id={id} initial={imported?.input ?? recipe ?? EMPTY_INPUT} missing={imported?.missing ?? []} />)}
    </RecipeFrame>
  );
}

// 手順。やることリストのように、1行に1つ書いて増やす。改行で次の行、空の行で消すキーを押すと前の行へ戻る
type StepRow = { key: number; text: string };
const toLines = (s: string) => s.split(/\r?\n/).map((x) => x.trim()).filter(Boolean);
function StepInput({ value, onText, ...props }: { value: string; onText: (s: string) => void } & Omit<React.ComponentProps<typeof Textarea>, "value" | "onChange">) {
  const ref = useRef<HTMLTextAreaElement>(null);
  // 長い手順は折り返して、欄の高さを文に合わせる
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const fit = () => {
      el.style.height = "auto";
      el.style.height = `${el.scrollHeight}px`;
    };
    fit();
    window.addEventListener("resize", fit);
    return () => window.removeEventListener("resize", fit);
  }, [value]);
  return <Textarea ref={ref} rows={1} value={value} onChange={(e) => onText(e.target.value)} {...props} />;
}

function StepsEditor({ rows, setRows }: { rows: StepRow[]; setRows: (rows: StepRow[]) => void }) {
  const [focusKey, setFocusKey] = useState<number | null>(null);
  /** n 行目を texts に置き換え、最後の行に入力を移す */
  const replace = (n: number, texts: string[]) => {
    const from = Math.max(-1, ...rows.map((r) => r.key)) + 1;
    const added = texts.map((text, i) => ({ key: i === 0 && rows[n] ? rows[n].key : from + i, text }));
    setRows([...rows.slice(0, n), ...added, ...rows.slice(n + 1)]);
    setFocusKey(added.at(-1)!.key);
  };
  const remove = (n: number) => setRows(rows.filter((_, i) => i !== n));
  return (
    <Group>
      {rows.map((r, n) => (
        <div key={r.key} className="flex items-start gap-1.5 py-1.5 pr-1.5">
          <span aria-hidden="true" className="flex h-11 w-6 shrink-0 items-center text-muted-foreground tabular-nums">{n + 1}</span>
          <StepInput
            id={`recipe-step-${r.key}`} aria-label={`手順${n + 1}`} className="min-h-11 min-w-0 flex-1 overflow-hidden rounded-field bg-muted px-3 py-2" maxLength={2000} enterKeyHint="next"
            autoFocus={r.key === focusKey} value={r.text}
            // 何行かの文を貼ったら、行ごとに分ける
            onText={(v) => (/\n/.test(v) ? replace(n, toLines(v).length > 0 ? toLines(v) : [""]) : setRows(rows.map((x) => (x.key === r.key ? { ...x, text: v } : x))))}
            onKeyDown={(e) => {
              if (e.nativeEvent.isComposing || e.keyCode === 229) return; // 変換の確定の Enter(Safari は 229 で届く)
              const at = e.currentTarget.selectionStart;
              if (e.key === "Enter") {
                e.preventDefault();
                if (r.text.trim() !== "") replace(n, [r.text.slice(0, at), r.text.slice(e.currentTarget.selectionEnd)]);
              } else if (e.key === "Backspace" && r.text === "" && n > 0) {
                e.preventDefault();
                document.getElementById(`recipe-step-${rows[n - 1].key}`)?.focus();
                remove(n);
              }
            }}
          />
          <Button type="button" variant="danger" size="text" aria-label={`手順${n + 1}を消す`} onClick={() => remove(n)}>消す</Button>
        </div>
      ))}
      <Button type="button" variant="ghost" size="text" onClick={() => replace(rows.length, [""])}>
        <PlusIcon />
        手順を足す
      </Button>
    </Group>
  );
}

type IngredientRow = { key: number; name: string; amount: string; unit: string };
const digits = (s: string) => s.normalize("NFKC").trim();
function EditForm({ id, initial, missing }: { id: string | null; initial: RecipeInput; missing: string[] }) {
  const { data, act, householdId, setDraft } = useRecipes();
  const go = useGo();
  const [newId] = useState(() => id ?? crypto.randomUUID()); // 保存をやり直しても、2つできない
  const [name, setName] = useState(initial.name);
  const [genreId, setGenreId] = useState(initial.genreId ?? "");
  const [categoryId, setCategoryId] = useState(initial.categoryId ?? "");
  const [active, setActive] = useState(initial.activeMinutes?.toString() ?? "");
  const [total, setTotal] = useState(initial.totalMinutes?.toString() ?? "");
  const [url, setUrl] = useState(initial.url);
  const [steps, setSteps] = useState<StepRow[]>(() => toLines(initial.steps).map((text, key) => ({ key, text })));
  const [tagIds, setTagIds] = useState(initial.tagIds);
  const [rows, setRows] = useState<IngredientRow[]>(() => initial.ingredients.map((i, key) => ({ key, ...i })));
  const [errors, setErrors] = useState<Partial<Record<"name" | "active" | "total" | "url", string>>>({});
  const setRow = (key: number, patch: Partial<IngredientRow>) => setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...patch } : r)));

  const save = async () => {
    const minutes = (s: string) => (digits(s) === "" ? null : Number(digits(s)));
    const bad = (s: string) => digits(s) !== "" && !/^\d{1,5}$/.test(digits(s));
    const next = {
      ...(name.trim() === "" && { name: "名前を入れてください" }),
      ...(bad(active) && { active: "分を数で入れてください" }),
      ...(bad(total) && { total: "分を数で入れてください" }),
      ...(url.trim() !== "" && !/^https?:\/\//i.test(url.trim()) && { url: "http で始まるリンクを入れてください" }),
    };
    setErrors(next);
    const first = Object.keys(next)[0];
    if (first) return document.getElementById(`recipe-${first}`)?.focus(); // 通知は「保存する」に重なるので出さない
    const input: RecipeInput = {
      name: name.trim(), genreId: genreId || null, categoryId: categoryId || null, activeMinutes: minutes(active), totalMinutes: minutes(total), url: url.trim(), steps: steps.map((x) => x.text.trim()).filter(Boolean).join("\n"), tagIds,
      ingredients: rows.map((r) => ({ name: r.name.trim(), amount: r.amount.trim(), unit: r.unit.trim() })).filter((r) => r.name !== ""),
    };
    if (await act({ key: "save", run: () => saveRecipe(householdId, newId, input) })) {
      setDraft(null);
      go(detailHref(newId));
    }
  };
  const text = (field: "name" | "active" | "total" | "url", label: string, value: string, set: (v: string) => void, props: React.ComponentProps<typeof Input> = {}) => (
    <Field label={label} htmlFor={`recipe-${field}`} error={errors[field]} errorId={`recipe-${field}-err`}>
      <Input bare id={`recipe-${field}`} value={value} autoComplete="off" className="text-right" aria-invalid={errors[field] ? true : undefined} aria-describedby={errors[field] ? `recipe-${field}-err` : undefined} onChange={(e) => set(e.target.value)} {...props} />
    </Field>
  );
  const select = (field: string, label: string, value: string, set: (v: string) => void, list: Master[]) => (
    <Field label={label} htmlFor={`recipe-${field}`}>
      <NativeSelect id={`recipe-${field}`} value={value} onChange={(e) => set(e.target.value)}>
        <option value="">なし</option>
        {list.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
      </NativeSelect>
    </Field>
  );
  return (
    <div className="mt-3">
      <Group>
        {text("name", "名前", name, setName, { maxLength: 100 })}
        {select("genre", "ジャンル", genreId, setGenreId, data.genres)}
        {select("category", "カテゴリ", categoryId, setCategoryId, data.categories)}
        {text("active", "作業(分)", active, setActive, { inputMode: "numeric" })}
        {text("total", "出来上がり(分)", total, setTotal, { inputMode: "numeric" })}
        {text("url", "リンク", url, setUrl, { inputMode: "url", maxLength: 2000 })}
      </Group>
      {missing.length > 0 && <p role="status" className="mx-4 mt-1.5 type-note text-warn-foreground">「{missing.join("」「")}」は登録に無いので、付けていません。近いものがあれば選んでください。</p>}
      <GroupSection title="タグ(押して付け外し)" note="新しいタグは、レシピの ⋯ の「タグを整理する」で作れます。">
        <Group>
          <div className="flex flex-wrap gap-x-2 py-1 pr-3.5">
            {data.tags.map((t) => (
              <Toggle key={t.id} pressed={tagIds.includes(t.id)} onPressedChange={(on) => setTagIds(on ? [...tagIds, t.id] : tagIds.filter((x) => x !== t.id))}>{t.name}</Toggle>
            ))}
          </div>
        </Group>
      </GroupSection>
      <GroupSection title="材料(品名・分量・単位)">
        <Group>
          {rows.map((r, n) => (
            <div key={r.key} className="flex items-center gap-1.5 py-1.5 pr-1.5">
              <Input aria-label={`材料${n + 1}の品名`} className="flex-1" value={r.name} maxLength={100} autoComplete="off" onChange={(e) => setRow(r.key, { name: e.target.value })} />
              <Input aria-label={`材料${n + 1}の分量`} className="w-16 px-2" value={r.amount} maxLength={20} autoComplete="off" onChange={(e) => setRow(r.key, { amount: e.target.value })} />
              <Input aria-label={`材料${n + 1}の単位`} className="w-16 px-2" value={r.unit} maxLength={20} autoComplete="off" onChange={(e) => setRow(r.key, { unit: e.target.value })} />
              <Button type="button" variant="danger" size="text" aria-label={`材料${n + 1}を消す`} onClick={() => setRows(rows.filter((x) => x.key !== r.key))}>消す</Button>
            </div>
          ))}
          <Button type="button" variant="ghost" size="text" onClick={() => setRows([...rows, { key: Math.max(-1, ...rows.map((r) => r.key)) + 1, name: "", amount: "", unit: "" }])}>
            <PlusIcon />
            材料を足す
          </Button>
        </Group>
      </GroupSection>
      <GroupSection title="手順">
        <StepsEditor rows={steps} setRows={setSteps} />
      </GroupSection>
      <Button type="button" className="mt-5 w-full" onClick={() => void save()}>保存する</Button>
    </div>
  );
}

// ---- 取り込み(RC-F02・F08) ----
/** 取り込んだ値を登録の形にする。名前の合うジャンル・カテゴリ・タグだけを付け、無い名前は missing に返す */
function resolve(x: Imported, data: RecipeData, base: Recipe | undefined): { input: RecipeInput; missing: string[] } {
  const find = (list: Master[], name: string) => list.find((m) => m.name === name)?.id ?? null;
  const genreId = find(data.genres, x.genre);
  const categoryId = find(data.categories, x.category);
  const tags = x.tags.map((t) => [t, find(data.tags, t)] as const);
  return {
    input: {
      name: x.name || base?.name || "", genreId: genreId ?? base?.genreId ?? null, categoryId: categoryId ?? base?.categoryId ?? null,
      activeMinutes: x.activeMinutes ?? base?.activeMinutes ?? null, totalMinutes: x.totalMinutes ?? base?.totalMinutes ?? null,
      url: x.url || base?.url || "", steps: x.steps, ingredients: x.ingredients,
      tagIds: [...new Set([...(base?.tagIds ?? []), ...tags.flatMap(([, id]) => id ?? [])])],
    },
    missing: [x.genre && !genreId ? x.genre : "", x.category && !categoryId ? x.category : "", ...tags.filter(([, id]) => !id).map(([t]) => t)].filter(Boolean),
  };
}

export function RecipeImportView() {
  const id = useSearchParams().get("id");
  const { data, draft, setDraft } = useRecipes();
  const go = useGo();
  const base = id ? data.recipes.find((r) => r.id === id) : undefined;
  const [source, setSource] = useState(draft?.recipeId === id ? draft.source : ""); // 編集から戻ったときは、貼った文を残す
  const [failed, setFailed] = useState(false);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(IMPORT_PROMPT);
      notify("指示文をコピーしました");
    } catch {
      notify("コピーできませんでした");
    }
  };
  const read = () => {
    const r = parseImport(source);
    setFailed(!r);
    if (!r) return;
    setDraft({ recipeId: base?.id ?? null, ...resolve(r, data, base), source });
    go(base ? editHref(base.id) : "/recipes/edit/");
  };
  return (
    <RecipeFrame backHref={base ? detailHref(base.id) : "/recipes/"} active="list" surface="grouped" title="取り込む">
      {() => (
        <div className="mt-3">
          <p className="px-4 type-note text-muted-foreground">1. 指示文をコピーして、Claude や Gemini に、レシピのページの文章と一緒に貼る</p>
          <Button type="button" className="mt-2 w-full" onClick={() => void copy()}>指示文をコピー</Button>
          <label htmlFor="import-source" className="mt-5 block px-4 type-note text-muted-foreground">2. 返ってきた結果をここに貼る</label>
          <Group className="mt-2">
            <Textarea id="import-source" className="min-h-56 py-3 pr-3.5" value={source} placeholder="ここに貼り付け" aria-invalid={failed || undefined} aria-describedby={failed ? "import-err" : undefined} onChange={(e) => { setSource(e.target.value); setFailed(false); }} />
          </Group>
          {failed && <p id="import-err" role="alert" className="mx-4 mt-2 text-sm text-destructive">読み取れませんでした。AI の返事の {"{"} から {"}"} までを貼ってください。貼った文は残しています。</p>}
          <Button type="button" className="mt-4 w-full" disabled={source.trim() === ""} onClick={read}>読み取って編集へ</Button>
        </div>
      )}
    </RecipeFrame>
  );
}

// ---- タグ・ジャンル・カテゴリの整理(RC-F05、OD-recipes-10・15) ----
const TAKEN = "同じ名前がもうあります";
function MasterGroup({ kind, title, noun, rows, countOf }: { kind: MasterKind; title: string; noun: string; rows: (Master & { isProtected?: boolean })[]; countOf: (id: string) => number }) {
  const { act, householdId } = useRecipes();
  const [adding, setAdding] = useState("");
  const [editing, setEditing] = useState<{ id: string; name: string } | null>(null);
  const messages = { name_taken: TAKEN, in_use: "使用中になったため、消せませんでした" };
  const add = async () => {
    const name = adding.trim();
    if (name && (await act({ key: `add:${kind}`, run: () => addMaster(kind, householdId, name), messages }))) setAdding("");
  };
  const rename = async () => {
    if (editing?.name.trim() && (await act({ key: editing.id, run: () => renameMaster(kind, editing.id, editing.name.trim()), messages }))) setEditing(null);
  };
  const remove = async (m: Master) => {
    if (await act({ key: m.id, run: () => deleteMaster(kind, m.id), messages })) notify(`「${m.name}」を消しました`, { label: "元に戻す", onClick: () => void act({ key: m.id, run: () => addMaster(kind, householdId, m.name), messages }) });
  };
  return (
    <GroupSection title={title}>
      <Group>
        {rows.map((m) =>
          editing?.id === m.id ? (
            <form key={m.id} className="flex items-center gap-2 py-1.5 pr-1.5" onSubmit={(e) => { e.preventDefault(); void rename(); }}>
              <Input autoFocus aria-label={`${m.name}の名前`} value={editing.name} maxLength={40} autoComplete="off" onChange={(e) => setEditing({ id: m.id, name: e.target.value })} />
              <Button type="submit" variant="ghost" size="text">保存</Button>
              <Button type="button" variant="quiet" size="text" onClick={() => setEditing(null)}>やめる</Button>
            </form>
          ) : (
            <div key={m.id} className="flex min-h-13 items-center pr-1.5">
              <span className="min-w-0 flex-1 py-1 break-words">
                {m.name}
                <span className="block type-note text-muted-foreground">{countOf(m.id)}件のレシピ{m.isProtected && "・消せないタグ(おすすめで使う)"}</span>
              </span>
              {!m.isProtected && (
                <>
                  {countOf(m.id) === 0 && <Button type="button" variant="danger" size="text" aria-label={`${m.name}を消す`} onClick={() => void remove(m)}>消す</Button>}
                  <Button type="button" variant="ghost" size="text" aria-label={`${m.name}を変更`} onClick={() => setEditing({ id: m.id, name: m.name })}>変更</Button>
                </>
              )}
            </div>
          ),
        )}
        <form className="flex min-h-13 items-center gap-2 pr-1.5" onSubmit={(e) => { e.preventDefault(); void add(); }}>
          <PlusIcon className="text-accent-strong" />
          <Input bare aria-label={`新しい${noun}`} placeholder={`新しい${noun}`} value={adding} maxLength={40} autoComplete="off" enterKeyHint="done" onChange={(e) => setAdding(e.target.value)} />
          {adding.trim() !== "" && <Button type="submit" variant="ghost" size="text">作る</Button>}
        </form>
      </Group>
    </GroupSection>
  );
}

export function TagsView() {
  const { data } = useRecipes();
  return (
    <RecipeFrame backHref="/recipes/" active="tags" surface="grouped" title="タグを整理する" lead="タグはここでだけ作れます。レシピの編集では、選ぶだけです。">
      {() => <div className="mt-3"><MasterGroup kind="recipe_tag" title="タグ" noun="タグ" rows={data.tags} countOf={(id) => data.recipes.filter((r) => r.tagIds.includes(id)).length} /></div>}
    </RecipeFrame>
  );
}

export function RecipeMastersView() {
  const { data } = useRecipes();
  return (
    <RecipeFrame backHref="/recipes/" active="masters" surface="grouped" title="ジャンルとカテゴリ">
      {() => (
        <div className="mt-3">
          <MasterGroup kind="recipe_genre" title="ジャンル" noun="ジャンル" rows={data.genres} countOf={(id) => data.recipes.filter((r) => r.genreId === id).length} />
          <MasterGroup kind="recipe_category" title="カテゴリ" noun="カテゴリ" rows={data.categories} countOf={(id) => data.recipes.filter((r) => r.categoryId === id).length} />
        </div>
      )}
    </RecipeFrame>
  );
}
