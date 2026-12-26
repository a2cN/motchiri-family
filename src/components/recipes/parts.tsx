"use client";

import { Dialog } from "@base-ui/react/dialog";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { OfflineCard, loadStateBody, notify } from "@/components/stock/bits";
import { Frame } from "@/components/stock/frame";
import { DownIcon, MoreIcon, NextIcon, SlidersIcon, type SectionIcon } from "@/components/stock/icons";
import type { ModuleNav } from "@/components/stock/sections";
import { useAfterDelay } from "@/components/stock/stock-provider";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { addCook, addNote, setCookDeleted, setNoteDeleted, updateNote } from "@/lib/supabase/recipes";
import { dishEmoji } from "@/modules/recipes/emoji";
import type { CookStat } from "@/modules/recipes/logic";
import type { Note, Recipe, RecipeData } from "@/modules/recipes/types";
import { cn } from "cn";
import { useRecipes } from "./provider";

// レシピの画面の部品(正典 docs/design/recipes/)。
const outline = (d: string): SectionIcon =>
  function Icon({ className }) {
    return (
      <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" className={cn("shrink-0", className)}>
        <path d={d} />
      </svg>
    );
  };
const BookIcon = outline("M5 4h10a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3zM5 17a3 3 0 0 1 3-3h10");
const PotIcon = outline("M4 10h16v5a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5zM2 10h20M9 6V4M15 6V4");

const NAV: ModuleNav = {
  title: "レシピ",
  label: "レシピの画面",
  sections: [
    { key: "list", href: "/recipes/", label: "レシピ", icon: BookIcon, tab: true, sidebar: true },
    { key: "plan", href: "/recipes/plan/", label: "献立", icon: PotIcon, tab: true, sidebar: true },
    { key: "tags", href: "/recipes/tags/", label: "タグを整理する", icon: SlidersIcon, tab: false, sidebar: true },
    { key: "masters", href: "/recipes/masters/", label: "ジャンルとカテゴリ", icon: SlidersIcon, tab: false, sidebar: true },
  ],
};

/** 読み込み中・失敗・電波なしをまとめた枠。読めてから中身を出す */
export function RecipeFrame({ children, ...frame }: Omit<React.ComponentProps<typeof Frame>, "nav" | "children"> & { children: () => React.ReactNode }) {
  const { load, offline, reload } = useRecipes();
  const slow = useAfterDelay(load === "loading", 1000);
  if (load !== "ready") {
    return (
      <Frame nav={NAV} {...frame} actions={undefined} bar={undefined}>
        {(load === "error" || slow) && loadStateBody({ load, offline, noun: "レシピ", onRetry: () => void reload(), className: "mt-4" })}
      </Frame>
    );
  }
  return (
    <Frame nav={NAV} {...frame}>
      {offline && <OfflineCard subject="レシピ" className="mt-3" />}
      {children()}
    </Frame>
  );
}

export const detailHref = (id: string) => `/recipes/detail/?id=${id}`;
export const editHref = (id: string) => `/recipes/edit/?id=${id}`;
export const importHref = (id: string | null) => (id ? `/recipes/import/?id=${id}` : "/recipes/import/");
export const shortDate = (iso: string) => `${Number(iso.slice(5, 7))}/${Number(iso.slice(8, 10))}`;
export const lastText = (s: CookStat | undefined) => (s ? `前回 ${shortDate(s.last)}` : "まだ作っていない");

const TINTS = ["bg-tint-1", "bg-tint-2", "bg-tint-3", "bg-tint-4"];
/** 写真の代わりの絵。淡い地に大きな絵文字 */
export function DishPic({ recipe, large = false }: { recipe: Recipe; large?: boolean }) {
  const pic = dishEmoji(recipe.name);
  return (
    <span aria-hidden="true" className={cn("flex items-center justify-center rounded-lg leading-none", large ? "h-33" : "h-28", TINTS[pic.codePointAt(0)! % 4])} style={{ fontSize: large ? 68 : 58 }}>
      {pic}
    </span>
  );
}

/** 下から出る面。題名と「閉じる」を持つ */
export function Sheet({ title, open, onClose, children }: { title: string; open: boolean; onClose: () => void; children: React.ReactNode }) {
  return (
    <Dialog.Root open={open} onOpenChange={(o) => !o && onClose()}>
      <Dialog.Portal>
        <Dialog.Backdrop className="fixed inset-0 z-40 bg-foreground/30" />
        <Dialog.Popup className="fixed inset-x-0 bottom-0 z-50 mx-auto max-h-[82dvh] w-full max-w-140 overflow-y-auto rounded-t-lg bg-popover px-5 pt-1.5 pb-safe text-popover-foreground shadow-menu outline-none">
          <div className="flex h-11 items-center justify-between">
            <Dialog.Title className="text-base font-strong">{title}</Dialog.Title>
            <Dialog.Close render={<Button type="button" variant="ghost" size="text" className="-mr-2" />}>閉じる</Dialog.Close>
          </div>
          {children}
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

export function SheetRow({ onClick, danger, selected, note, children }: { onClick: () => void; danger?: boolean; selected?: boolean; note?: string; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onClick}
      className={cn("press flex min-h-13 w-full items-center gap-3 border-t border-border text-left text-base outline-none first-of-type:border-t-0 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring", danger && "text-destructive")}
    >
      <span className="min-w-0 flex-1">
        {children}
        {note && <span className="block type-note text-muted-foreground">{note}</span>}
      </span>
      {selected && <span aria-hidden="true" className="font-strong text-accent-strong">✓</span>}
      {note && <NextIcon className="text-muted-foreground" />}
    </button>
  );
}

/** 右上の ⋯。押すと下から項目が出る */
export function MoreSheet({ title, actions }: { title: string; actions: { label: string; danger?: boolean; onSelect: () => void }[] }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button type="button" variant="ghost" size="icon" aria-label="その他" onClick={() => setOpen(true)}>
        <MoreIcon />
      </Button>
      <Sheet title={title} open={open} onClose={() => setOpen(false)}>
        {actions.map((a) => (
          <SheetRow
            key={a.label}
            danger={a.danger}
            onClick={() => {
              setOpen(false);
              a.onSelect();
            }}
          >
            {a.label}
          </SheetRow>
        ))}
      </Sheet>
    </>
  );
}

// ---- 絞り込み(RC-F03) ----
export type RecipeFilter = { genre: string | null; category: string | null; tag: string | null };
export const NO_FILTER: RecipeFilter = { genre: null, category: null, tag: null };
export const matches = (r: Recipe, f: RecipeFilter) =>
  (!f.genre || r.genreId === f.genre) && (!f.category || r.categoryId === f.category) && (!f.tag || r.tagIds.includes(f.tag));

export function FilterChips({ data, value, onChange }: { data: RecipeData; value: RecipeFilter; onChange: (f: RecipeFilter) => void }) {
  const [open, setOpen] = useState<keyof RecipeFilter | null>(null);
  const kinds = [
    ["genre", "ジャンル", data.genres],
    ["category", "カテゴリ", data.categories],
    ["tag", "タグ", data.tags],
  ] as const;
  return (
    <div role="group" aria-label="絞り込み" className="flex flex-wrap gap-x-2">
      {kinds.map(([key, label, list]) => {
        const picked = list.find((x) => x.id === value[key]);
        const pick = (id: string | null) => {
          onChange({ ...value, [key]: id });
          setOpen(null);
        };
        return (
          <div key={key} className="min-w-0">
            <button type="button" aria-label={picked ? `${label}: ${picked.name}` : label} aria-haspopup="dialog" onClick={() => setOpen(key)} className="press flex h-11 max-w-full min-w-11 items-center rounded-control outline-none focus-visible:outline-2 focus-visible:outline-ring">
              <span className={cn("flex h-7.5 min-w-0 items-center gap-1 rounded-control pr-2 pl-3 text-sm", picked ? "bg-secondary font-strong text-accent-strong" : "bg-muted")}>
                <span className="truncate">{picked?.name ?? label}</span>
                <DownIcon className="size-3.5" />
              </span>
            </button>
            <Sheet title={label} open={open === key} onClose={() => setOpen(null)}>
              <SheetRow selected={!picked} onClick={() => pick(null)}>
                すべて
              </SheetRow>
              {list.map((x) => (
                <SheetRow key={x.id} selected={x.id === value[key]} onClick={() => pick(x.id)}>
                  {x.name}
                </SheetRow>
              ))}
            </Sheet>
          </div>
        );
      })}
    </div>
  );
}

// ---- 振り返り(RC-F06) ----
export type NoteTarget = { recipe: Recipe; note: Note | null };
export function NoteSheet({ target, onClose }: { target: NoteTarget | null; onClose: () => void }) {
  return (
    <Sheet title="振り返り" open={target !== null} onClose={onClose}>
      {target && <NoteForm key={target.note?.id ?? "new"} {...target} onClose={onClose} />}
    </Sheet>
  );
}
function NoteForm({ recipe, note, onClose }: NoteTarget & { onClose: () => void }) {
  const { householdId, act } = useRecipes();
  const [body, setBody] = useState(note?.body ?? "");
  const save = async () => {
    if (body.trim() === "") return;
    if (await act({ key: "note", run: () => (note ? updateNote(note.id, body) : addNote(householdId, recipe.id, body)) })) onClose();
  };
  const remove = async () => {
    if (!note) return;
    onClose();
    if (await act({ key: "note", run: () => setNoteDeleted(note.id, true) }))
      notify("振り返りを消しました", { label: "元に戻す", onClick: () => void act({ key: "note", run: () => setNoteDeleted(note.id, false) }) });
  };
  return (
    <>
      <p className="type-note text-muted-foreground">
        {recipe.name}
        {note && `・${shortDate(note.notedOn)}`}
      </p>
      <Textarea aria-label="振り返りの文" className="mt-2 min-h-32 rounded-field bg-muted p-3" maxLength={2000} value={body} onChange={(e) => setBody(e.target.value)} placeholder="実際はこう作った、こういう味が良かった など" />
      <Button type="button" className="mt-3 w-full" onClick={() => void save()}>
        保存する
      </Button>
      {note && (
        <Button type="button" variant="danger" className="mt-1 w-full" onClick={() => void remove()}>
          この振り返りを消す
        </Button>
      )}
    </>
  );
}

// ---- 「作った」(MP-F04、RC-F07) ----
export function useCook() {
  const { householdId, act, data } = useRecipes();
  const cook = async (recipe: Recipe, planItemId: string | null, today: string) => {
    const id = crypto.randomUUID();
    const ok = await act({
      key: `cook:${planItemId ?? recipe.id}`,
      run: () => addCook(householdId, id, recipe.id, planItemId),
      patch: (d) => ({ ...d, cooks: [...d.cooks, { id, recipeId: recipe.id, planItemId, cookedOn: today }] }),
      messages: { name_taken: "もう「作った」になっています" },
    });
    if (ok) notify(`${recipe.name}を作った`, { label: "元に戻す", onClick: () => void uncook(id) });
  };
  const uncook = (cookId: string) =>
    act({ key: `uncook:${cookId}`, run: () => setCookDeleted(cookId, true), patch: (d) => ({ ...d, cooks: d.cooks.filter((c) => c.id !== cookId) }) });
  return { cook, uncook, cookOf: (planItemId: string) => data.cooks.find((c) => c.planItemId === planItemId) };
}

/** 保存できたら行き先へ移る */
export function useGo() {
  const router = useRouter();
  return (href: string) => router.push(href);
}
