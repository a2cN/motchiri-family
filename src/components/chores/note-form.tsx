"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { ConfirmDelete } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { StateCard, notify } from "@/components/stock/bits";
import { Group } from "@/components/stock/card";
import { archiveHref, notesHref } from "@/modules/chores/routes";
import type { Note } from "@/modules/chores/types";
import { ChoreFrame, TitleField, useDraft, useOnlineGuard } from "./bits";
import { useChores } from "./chores-provider";

// 覚書の追加と編集(正典 docs/design/chores/ の 11)。

const TITLE_EMPTY = "題名を入れてください";
/** 本文は打つのを止めてから保存する(1文字ごとに送らない) */
const BODY_SAVE_MS = 800;

function BodyField(props: React.ComponentProps<"textarea">) {
  return (
    <div className="mt-5 rounded-lg bg-card px-4 py-3">
      <Label htmlFor="note-body" className="sr-only">
        本文
      </Label>
      <Textarea id="note-body" className="min-h-[40dvh]" maxLength={10_000} {...props} />
    </div>
  );
}

export function NoteNewView() {
  const router = useRouter();
  const { store } = useChores();
  const guard = useOnlineGuard();
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [error, setError] = useState<string | null>(null);
  const add = () => {
    if (title.trim() === "") {
      setError(TITLE_EMPTY);
      document.getElementById("note-title")?.focus();
      return;
    }
    if (!guard() || !store.addNote({ title, body })) return;
    router.push(notesHref);
  };
  return (
    <ChoreFrame active="notes" noun="覚書" backHref={notesHref} cancel title="覚書の追加" titleHidden surface="grouped">
      <TitleField
        id="note-title"
        label="題名"
        placeholder="例: 防災グッズの状況"
        value={title}
        error={error}
        onChange={(v) => {
          setTitle(v);
          setError(null);
        }}
      />
      <BodyField value={body} onChange={(e) => setBody(e.target.value)} />
      <Button type="button" className="mt-5 w-full" onClick={add}>
        追加する
      </Button>
    </ChoreFrame>
  );
}

export function NoteEditView() {
  const id = useSearchParams().get("id");
  const { snapshot } = useChores();
  const [leaving, setLeaving] = useState(false);
  const note = snapshot.data.notes.find((n) => n.id === id);
  return (
    <ChoreFrame active="notes" noun="覚書" backHref={note?.archivedAt ? archiveHref : notesHref} title="覚書の編集" titleHidden surface="grouped" headerNote="自動で保存">
      {note && !leaving ? (
        <Editor key={note.id} note={note} onLeave={() => setLeaving(true)} />
      ) : (
        !leaving && (
          <StateCard title="覚書がありません" className="mt-4">
            左上の「‹」から、一覧に戻ってください。
          </StateCard>
        )
      )}
    </ChoreFrame>
  );
}

function Editor({ note, onLeave }: { note: Note; onLeave: () => void }) {
  const router = useRouter();
  const { store, snapshot } = useChores();
  const guard = useOnlineGuard();
  const { offline } = snapshot;
  const archived = note.archivedAt !== null;
  const [title, setTitle] = useDraft(note.title);
  const [body, setBody] = useDraft(note.body);
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);

  // まだ保存していない本文。画面を離れるとき・アプリを裏に回すときに、待たずに送る
  const unsaved = useRef<{ text: string; timer: ReturnType<typeof setTimeout> } | null>(null);
  const saveBody = useRef(() => {});
  useEffect(() => {
    saveBody.current = () => {
      const u = unsaved.current;
      if (!u) return;
      clearTimeout(u.timer);
      unsaved.current = null;
      store.updateNote(note.id, { body: u.text });
    };
  }, [store, note.id]);
  useEffect(() => {
    const flush = () => saveBody.current();
    const hidden = () => document.visibilityState === "hidden" && flush();
    document.addEventListener("visibilitychange", hidden);
    return () => {
      document.removeEventListener("visibilitychange", hidden);
      flush();
    };
  }, []);

  const leave = (message?: string) => {
    onLeave();
    router.push(archived ? archiveHref : notesHref);
    if (message) notify(message);
  };
  return (
    <>
      <TitleField
        id="note-title"
        label="題名"
        value={title.value}
        error={error}
        readOnly={offline}
        onFocus={title.focus}
        onChange={(v) => {
          setTitle(v);
          setError(null);
        }}
        onBlur={() => {
          title.blur();
          const next = title.value.trim();
          if (next === "") setError(TITLE_EMPTY);
          else {
            setTitle(next);
            if (next !== note.title) store.updateNote(note.id, { title: next });
          }
        }}
      />
      <BodyField
        value={body.value}
        readOnly={offline}
        onFocus={body.focus}
        onBlur={() => {
          body.blur();
          saveBody.current();
        }}
        onChange={(e) => {
          const text = e.target.value;
          setBody(text);
          if (unsaved.current) clearTimeout(unsaved.current.timer);
          unsaved.current = { text, timer: setTimeout(() => saveBody.current(), BODY_SAVE_MS) };
        }}
      />
      <Group className="mt-5">
        <Button
          type="button"
          variant="ghost"
          size="text"
          className="h-11.5 w-full justify-start px-0 text-base"
          onClick={() => {
            if (!guard()) return;
            saveBody.current();
            store.setNoteArchived(note.id, !archived);
            leave(archived ? "通常の一覧に戻しました" : "アーカイブしました");
          }}
        >
          {archived ? "通常の一覧に戻す" : "アーカイブする"}
        </Button>
      </Group>
      <div className="mt-5 flex justify-center">
        <Button type="button" variant="danger" size="text" className="text-base" onClick={() => guard() && setConfirming(true)}>
          この覚書を削除
        </Button>
      </div>
      <ConfirmDelete
        open={confirming}
        onClose={() => setConfirming(false)}
        title={`「${note.title}」を削除しますか`}
        onConfirm={() => {
          if (!guard()) return;
          if (unsaved.current) clearTimeout(unsaved.current.timer);
          unsaved.current = null;
          store.deleteNote(note.id);
          leave();
        }}
      >
        元に戻せません。
      </ConfirmDelete>
    </>
  );
}
