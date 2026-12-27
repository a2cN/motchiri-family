"use client";

import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { notify } from "@/components/stock/bits";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { addNote, setNoteDeleted, updateNote } from "@/lib/supabase/recipes";
import type { Note, Recipe } from "@/modules/recipes/types";
import { todayInJst } from "@/modules/stock/dates";
import { Sheet, shortDate } from "./parts";
import { useRecipes } from "./provider";
import { SaveButton, useSave, useUnsaved } from "./save";

// ---- 振り返り(RC-F06) ----
export type NoteTarget = { recipe: Recipe; note: Note | null };
type Ask = (fn: () => void) => void;
export function NoteSheet({ target, onClose }: { target: NoteTarget | null; onClose: () => void }) {
  const ask = useRef<Ask>((fn) => fn());
  return (
    <Sheet title="振り返り" open={target !== null} onClose={() => ask.current(onClose)}>
      {target && <NoteForm key={target.note?.id ?? "new"} {...target} askRef={ask} onClose={onClose} />}
    </Sheet>
  );
}
function NoteForm({ recipe, note, askRef, onClose }: NoteTarget & { askRef: React.RefObject<Ask>; onClose: () => void }) {
  const { householdId, act } = useRecipes();
  const [id] = useState(() => note?.id ?? crypto.randomUUID()); // 押し直しても2つにならない
  const [body, setBody] = useState(note?.body ?? "");
  const { save, saving, error } = useSave();
  const { ask, leave, dialog } = useUnsaved(body !== (note?.body ?? ""), saving);
  useEffect(() => {
    askRef.current = ask;
    return () => {
      askRef.current = (fn) => fn();
    };
  });
  // 「作った」などの前の知らせが「保存する」を隠さないように消す
  useEffect(() => void toast.dismiss(), []);

  const submit = async () => {
    if (body.trim() === "") return;
    const saved: Note = { id, recipeId: recipe.id, notedOn: note?.notedOn ?? todayInJst(), body };
    const ok = await save({
      key: "note",
      run: () => (note ? updateNote(id, body) : addNote(householdId, id, recipe.id, body)),
      commit: (d) => ({ ...d, notes: d.notes.some((n) => n.id === id) ? d.notes.map((n) => (n.id === id ? saved : n)) : [saved, ...d.notes] }),
    });
    if (ok) leave(onClose);
  };
  const remove = async () => {
    leave(onClose);
    if (await act({ key: "note", run: () => setNoteDeleted(id, true) }))
      notify("振り返りを消しました", { label: "元に戻す", onClick: () => void act({ key: "note", run: () => setNoteDeleted(id, false) }) });
  };
  return (
    <>
      <p className="type-note text-muted-foreground">
        {recipe.name}
        {note && `・${shortDate(note.notedOn)}`}
      </p>
      <Textarea aria-label="振り返りの文" className="mt-2 min-h-32 rounded-field bg-muted p-3" maxLength={2000} value={body} readOnly={saving} onChange={(e) => setBody(e.target.value)} placeholder="実際はこう作った、こういう味が良かった など" />
      <SaveButton className="mt-3" saving={saving} error={error} disabled={body.trim() === ""} onClick={() => void submit()}>保存する</SaveButton>
      {note && (
        <Button type="button" variant="danger" className="mt-1 w-full" disabled={saving} onClick={() => void remove()}>
          この振り返りを消す
        </Button>
      )}
      {dialog}
    </>
  );
}
