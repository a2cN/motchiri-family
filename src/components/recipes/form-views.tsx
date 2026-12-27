"use client";

import { useSearchParams } from "next/navigation";
import { useLayoutEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { EmptyState, Field, NativeSelect, notify } from "@/components/stock/bits";
import { Group, GroupSection } from "@/components/stock/card";
import { PlusIcon } from "@/components/stock/icons";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Toggle } from "@/components/ui/toggle";
import { addMaster, deleteMaster, renameMaster, saveRecipe, type MasterKind } from "@/lib/supabase/recipes";
import { IMPORT_PROMPT, importProblem, parseImport, stripMarker, type Imported } from "@/modules/recipes/import";
import { EMPTY_INPUT, type Master, type Missing, type Recipe, type RecipeData, type RecipeInput } from "@/modules/recipes/types";
import { RecipeFrame, detailHref, editHref, importHref, useGo } from "./parts";
import { useRecipes } from "./provider";
import { SaveButton, useSave, useUnsaved } from "./save";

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
      {() => (id && !recipe ? <EmptyState pic="📖" title="このレシピはありません" /> : <EditForm key={id ?? "new"} id={id} initial={imported?.input ?? recipe ?? EMPTY_INPUT} missing={imported?.missing ?? []} dropped={imported?.dropped ?? []} />)}
    </RecipeFrame>
  );
}

// 手順。やることリストのように、1行に1つ書いて増やす。改行で次の行、行の先頭で消すキーを押すと前の行につなぐ(OD-recipes-21)
type StepRow = { key: string; text: string };
const newStep = (text: string): StepRow => ({ key: crypto.randomUUID(), text });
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

function StepsEditor({ rows, setRows }: { rows: StepRow[]; setRows: React.Dispatch<React.SetStateAction<StepRow[]>> }) {
  const [caret, setCaret] = useState<{ key: string; at: number } | null>(null);
  useLayoutEffect(() => {
    const el = caret && document.getElementById(`recipe-step-${caret.key}`);
    if (!(el instanceof HTMLTextAreaElement)) return;
    el.focus();
    el.setSelectionRange(caret!.at, caret!.at);
  }, [caret]);
  /** n 行目を texts に置き換え、最後の行の at 文字目に入力を移す */
  const replace = (n: number, texts: string[], at: number) => {
    const added = texts.map((text, i) => (i === 0 && rows[n] ? { ...rows[n], text } : newStep(text)));
    setRows([...rows.slice(0, n), ...added, ...rows.slice(n + 1)]);
    setCaret({ key: added.at(-1)!.key, at });
  };
  const paste = (n: number, v: string) => {
    const lines = toLines(v).map(stripMarker).filter(Boolean);
    replace(n, lines.length > 0 ? lines : [""], lines.at(-1)?.length ?? 0);
  };
  const joinPrev = (n: number) => {
    const prev = rows[n - 1];
    setRows([...rows.slice(0, n - 1), { ...prev, text: prev.text + rows[n].text }, ...rows.slice(n + 1)]);
    setCaret({ key: prev.key, at: prev.text.length });
  };
  const remove = (n: number) => {
    const row = rows[n];
    setRows(rows.filter((r) => r !== row));
    if (row.text.trim() === "") return;
    notify(`手順${n + 1}を消しました`, { label: "元に戻す", onClick: () => setRows((now) => (now.some((r) => r.key === row.key) ? now : now.toSpliced(n, 0, row))) });
  };
  return (
    <Group>
      {rows.map((r, n) => (
        <div key={r.key} className="flex items-start gap-1.5 py-1.5 pr-1.5">
          <span aria-hidden="true" className="flex h-11 w-6 shrink-0 items-center text-muted-foreground tabular-nums">{n + 1}</span>
          <StepInput
            id={`recipe-step-${r.key}`} aria-label={`手順${n + 1}`} className="min-h-11 min-w-0 flex-1 overflow-hidden rounded-field bg-muted px-3 py-2" enterKeyHint="next"
            value={r.text}
            // 何行かの文を貼ったら、行ごとに分ける
            onText={(v) => (/\n/.test(v) ? paste(n, v) : setRows(rows.map((x) => (x.key === r.key ? { ...x, text: v } : x))))}
            onKeyDown={(e) => {
              if (e.nativeEvent.isComposing || e.keyCode === 229) return; // 変換の確定の Enter(Safari は 229 で届く)
              const at = e.currentTarget.selectionStart;
              if (e.key === "Enter") {
                e.preventDefault();
                if (r.text.trim() !== "") replace(n, [r.text.slice(0, at), r.text.slice(e.currentTarget.selectionEnd)], 0);
              } else if (e.key === "Backspace" && at === 0 && e.currentTarget.selectionEnd === 0 && n > 0) {
                e.preventDefault();
                joinPrev(n);
              }
            }}
          />
          <Button type="button" variant="danger" size="text" aria-label={`手順${n + 1}を消す`} onClick={() => remove(n)}>消す</Button>
        </div>
      ))}
      <Button type="button" variant="ghost" size="text" onClick={() => replace(rows.length, [""], 0)}>
        <PlusIcon />
        手順を足す
      </Button>
    </Group>
  );
}

type IngredientRow = { key: number; name: string; amount: string; unit: string };
const MAX_STEPS = 20_000; // DB の上限
const digits = (s: string) => s.normalize("NFKC").trim();
function EditForm({ id, initial, missing, dropped }: { id: string | null; initial: RecipeInput; missing: Missing[]; dropped: string[] }) {
  const { data, householdId, setDraft } = useRecipes();
  const { save, saving, error } = useSave();
  const go = useGo();
  const [newId] = useState(() => id ?? crypto.randomUUID()); // 保存をやり直しても、2つできない
  const [name, setName] = useState(initial.name);
  const [genreId, setGenreId] = useState(initial.genreId ?? "");
  const [categoryId, setCategoryId] = useState(initial.categoryId ?? "");
  const [active, setActive] = useState(initial.activeMinutes?.toString() ?? "");
  const [total, setTotal] = useState(initial.totalMinutes?.toString() ?? "");
  const [url, setUrl] = useState(initial.url);
  const [steps, setSteps] = useState<StepRow[]>(() => toLines(initial.steps).map(newStep));
  const [tagIds, setTagIds] = useState(initial.tagIds);
  const [rows, setRows] = useState<IngredientRow[]>(() => initial.ingredients.map((i, key) => ({ key, ...i })));
  const [errors, setErrors] = useState<Partial<Record<"name" | "active" | "total" | "url" | "ingredients" | "steps", string>>>({});
  // 選んで埋まったジャンル・カテゴリは、知らせから外す(評価 F20)
  const unmatched = missing.filter((m) => !(m.kind === "genre" && genreId) && !(m.kind === "category" && categoryId));
  const addIngredient = () => {
    const key = Math.max(-1, ...rows.map((r) => r.key)) + 1;
    // 足した行の品名に、そのまま書けるようにする(評価 F21)。iOS は押した処理の中で移さないとキーボードが出ない
    flushSync(() => setRows([...rows, { key, name: "", amount: "", unit: "" }]));
    document.getElementById(`ingredient-${key}`)?.focus();
  };
  const setRow = (key: number, patch: Partial<IngredientRow>) => setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...patch } : r)));

  const stepText = steps.map((x) => x.text.trim()).filter(Boolean).join("\n");
  const ingredients = rows.map((r) => ({ name: r.name.trim(), amount: r.amount.trim(), unit: r.unit.trim() })).filter((r) => r.name || r.amount || r.unit);
  const nameless = rows.find((r) => r.name.trim() === "" && (r.amount.trim() || r.unit.trim())); // 分量だけの行を、黙って捨てない
  const now = JSON.stringify([name, genreId, categoryId, active, total, url, stepText, tagIds, ingredients]);
  const [first] = useState(now);
  const { leave, dialog } = useUnsaved(now !== first, saving);

  const submit = async () => {
    const minutes = (s: string) => (digits(s) === "" ? null : Number(digits(s)));
    const bad = (s: string) => digits(s) !== "" && !/^\d{1,5}$/.test(digits(s));
    const next = {
      ...(name.trim() === "" && { name: "名前を入れてください" }),
      ...(bad(active) && { active: "分を数で入れてください" }),
      ...(bad(total) && { total: "分を数で入れてください" }),
      ...(url.trim() !== "" && !/^https?:\/\//i.test(url.trim()) && { url: "http で始まるリンクを入れてください" }),
      ...(nameless && { ingredients: "品名の無い材料があります。品名を入れるか、行を消してください。" }),
      ...(stepText.length > MAX_STEPS && { steps: `手順が長すぎます。全部で${MAX_STEPS}字までにしてください(今は${stepText.length}字)。` }),
    };
    setErrors(next);
    const bad1 = Object.keys(next)[0];
    if (bad1) return document.getElementById(bad1 === "ingredients" ? `ingredient-${nameless!.key}` : bad1 === "steps" ? `recipe-step-${steps[0].key}` : `recipe-${bad1}`)?.focus(); // 通知は「保存する」に重なるので出さない
    const input: RecipeInput = {
      name: name.trim(), genreId: genreId || null, categoryId: categoryId || null, activeMinutes: minutes(active), totalMinutes: minutes(total), url: url.trim(), steps: stepText, tagIds, ingredients,
    };
    const saved: Recipe = { ...input, id: newId };
    const ok = await save({
      key: `recipe:${newId}`,
      run: () => saveRecipe(householdId, newId, input),
      commit: (d) => ({ ...d, recipes: d.recipes.some((r) => r.id === newId) ? d.recipes.map((r) => (r.id === newId ? saved : r)) : [saved, ...d.recipes] }),
    });
    if (!ok) return;
    leave(() => {
      setDraft(null);
      go(detailHref(newId));
    });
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
    <fieldset disabled={saving} className="mt-3 min-w-0">
      <Group>
        {text("name", "名前", name, setName, { maxLength: 100 })}
        {select("genre", "ジャンル", genreId, setGenreId, data.genres)}
        {select("category", "カテゴリ", categoryId, setCategoryId, data.categories)}
        {text("active", "作業(分)", active, setActive, { inputMode: "numeric" })}
        {text("total", "出来上がり(分)", total, setTotal, { inputMode: "numeric" })}
        {text("url", "リンク", url, setUrl, { inputMode: "url", maxLength: 2000 })}
      </Group>
      {unmatched.length > 0 && <p role="status" className="mx-4 mt-1.5 type-note text-warn-foreground">「{unmatched.map((m) => m.name).join("」「")}」は登録に無いので、付けていません。近いものがあれば選んでください。</p>}
      {dropped.length > 0 && <p role="status" className="mx-4 mt-1.5 type-note text-warn-foreground">{dropped.join("・")}は読み取れませんでした。手で入れてください。</p>}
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
              <Input id={`ingredient-${r.key}`} aria-label={`材料${n + 1}の品名`} aria-invalid={(errors.ingredients && r.key === nameless?.key) || undefined} className="flex-1" value={r.name} maxLength={100} autoComplete="off" onChange={(e) => setRow(r.key, { name: e.target.value })} />
              <Input aria-label={`材料${n + 1}の分量`} className="w-16 px-2" value={r.amount} maxLength={20} autoComplete="off" onChange={(e) => setRow(r.key, { amount: e.target.value })} />
              <Input aria-label={`材料${n + 1}の単位`} className="w-16 px-2" value={r.unit} maxLength={20} autoComplete="off" onChange={(e) => setRow(r.key, { unit: e.target.value })} />
              <Button type="button" variant="danger" size="text" aria-label={`材料${n + 1}を消す`} onClick={() => setRows(rows.filter((x) => x.key !== r.key))}>消す</Button>
            </div>
          ))}
          <Button type="button" variant="ghost" size="text" onClick={addIngredient}>
            <PlusIcon />
            材料を足す
          </Button>
        </Group>
        {errors.ingredients && nameless && <p role="alert" className="mx-4 mt-1.5 text-sm text-destructive">{errors.ingredients}</p>}
      </GroupSection>
      <GroupSection title="手順">
        <StepsEditor rows={steps} setRows={setSteps} />
        {errors.steps && <p role="alert" className="mx-4 mt-1.5 text-sm text-destructive">{errors.steps}</p>}
      </GroupSection>
      <SaveButton className="mt-5" saving={saving} error={error} onClick={() => void submit()}>保存する</SaveButton>
      {dialog}
    </fieldset>
  );
}

// ---- 取り込み(RC-F02・F08) ----
/** 取り込んだ値を登録の形にする。名前の合うジャンル・カテゴリ・タグだけを付け、無い名前は missing に返す */
function resolve(x: Imported, data: RecipeData, base: Recipe | undefined): { input: RecipeInput; missing: Missing[]; dropped: string[] } {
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
    missing: [
      ...(x.genre && !genreId ? [{ kind: "genre" as const, name: x.genre }] : []),
      ...(x.category && !categoryId ? [{ kind: "category" as const, name: x.category }] : []),
      ...tags.filter(([, id]) => !id).map(([name]) => ({ kind: "tag" as const, name })),
    ],
    dropped: x.dropped,
  };
}

export function RecipeImportView() {
  const id = useSearchParams().get("id");
  const { data, draft, setDraft } = useRecipes();
  const go = useGo();
  const base = id ? data.recipes.find((r) => r.id === id) : undefined;
  const [source, setSource] = useState(draft?.recipeId === id ? draft.source : ""); // 編集から戻ったときは、貼った文を残す
  const [failed, setFailed] = useState<string | null>(null);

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
    setFailed(r ? null : importProblem(source));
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
            <Textarea id="import-source" className="min-h-56 py-3 pr-3.5" value={source} placeholder="ここに貼り付け" aria-invalid={failed ? true : undefined} aria-describedby={failed ? "import-err" : undefined} onChange={(e) => { setSource(e.target.value); setFailed(null); }} />
          </Group>
          {failed && <p id="import-err" role="alert" className="mx-4 mt-2 text-sm text-destructive">読み取れませんでした。{failed}貼った文は残しています。</p>}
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
