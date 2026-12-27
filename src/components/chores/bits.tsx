"use client";

import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { DateField, Field, MSG_OFFLINE, NativeSelect, OfflineCard, loadStateBody, notify } from "@/components/stock/bits";
import { Frame } from "@/components/stock/frame";
import { ChoreIcon, NoteIcon } from "@/components/stock/icons";
import type { ModuleNav } from "@/components/stock/sections";
import { useAfterDelay } from "@/components/stock/stock-provider";
import { INTERVAL_UNITS, parseIntervalCount } from "@/modules/chores/chores";
import { choresHref, notesHref } from "@/modules/chores/routes";
import type { Interval, IntervalUnit } from "@/modules/chores/types";
import { useChores } from "./chores-provider";

// やることと覚書の画面の部品(正典 docs/design/chores/)。

const CHORE_NAV: ModuleNav = {
  title: "やること",
  label: "やることの画面",
  sections: [
    { key: "chores", href: choresHref, label: "やること", icon: ChoreIcon, tab: true, sidebar: true },
    { key: "notes", href: notesHref, label: "覚書", icon: NoteIcon, tab: true, sidebar: true },
  ],
};

/** 画面の枠。読み込み中・失敗・電波が無いときの知らせは、どの画面も同じなのでここで出す */
export function ChoreFrame({ children, noun, ...props }: Omit<React.ComponentProps<typeof Frame>, "nav" | "active"> & { active: "chores" | "notes"; noun: "やること" | "覚書" }) {
  const { store, snapshot } = useChores();
  const { load, offline } = snapshot;
  const slow = useAfterDelay(load === "loading", 1000);
  const body = load === "loading" && !slow ? null : (loadStateBody({ load, offline, noun, onRetry: () => store.reload(), className: "mt-4" }) ?? (
    <>
      {offline && <OfflineCard subject={noun} className="mt-4" />}
      {children}
    </>
  ));
  return (
    <Frame nav={CHORE_NAV} {...props} actions={load === "ready" ? props.actions : undefined}>
      {body}
    </Frame>
  );
}

/** 変える操作の前に、電波を確かめる。無ければ知らせて false */
export function useOnlineGuard(): () => boolean {
  const { offline } = useChores().snapshot;
  return () => {
    if (offline) notify(MSG_OFFLINE);
    return !offline;
  };
}

/** 画面の題名の代わりになる、名前・題名の欄 */
export function TitleField({
  id, label, value, placeholder, error, readOnly, onChange, onFocus, onBlur,
}: {
  id: string; label: string; value: string; placeholder?: string; error?: string | null; readOnly?: boolean; onChange: (v: string) => void; onFocus?: () => void; onBlur?: () => void;
}) {
  return (
    <div className="mt-2 px-1">
      <Label htmlFor={id} className="text-xs text-muted-foreground">
        {label}
      </Label>
      <Input
        bare
        id={id}
        className="rounded-none border-b border-input text-2xl font-heading"
        value={value}
        placeholder={placeholder}
        maxLength={100}
        autoComplete="off"
        enterKeyHint="done"
        readOnly={readOnly}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-err` : undefined}
        onFocus={onFocus}
        onBlur={onBlur}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.nativeEvent.isComposing) e.currentTarget.blur();
        }}
      />
      {error && (
        <p id={`${id}-err`} className="mt-1 type-note text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}

/** 期限の行。空にもできる */
export function DueField({ id, label = "期限", value, today, readOnly, onChange }: { id: string; label?: string; value: string | null; today: string; readOnly?: boolean; onChange: (v: string | null) => void }) {
  return (
    <Field label={label} htmlFor={id}>
      <DateField id={id} value={value ?? ""} today={today} readOnly={readOnly} onChange={(v) => onChange(v || null)} />
      {value && (
        <Button type="button" variant="ghost" size="text" className="-mr-2" aria-label={`${label}を空にする`} aria-disabled={readOnly || undefined} onClick={() => onChange(null)}>
          空にする
        </Button>
      )}
    </Field>
  );
}

/** 間隔の行。単位を選ぶと数の欄が出る。正しい値になったときだけ onChange を呼ぶ */
export function IntervalField({ id, value, disabled, onChange }: { id: string; value: Interval | null; disabled?: boolean; onChange: (v: Interval | null) => void }) {
  const saved = value ? String(value.count) : "";
  const [text, setText] = useDraft(saved);
  const [error, setError] = useState(false);
  const commit = () => {
    if (!value) return;
    const count = parseIntervalCount(text.value);
    setError(count === null);
    if (count !== null && count !== value.count) onChange({ ...value, count });
  };
  return (
    <Field label="間隔" htmlFor={`${id}-unit`} error={error ? "1〜999 の数を入れてください" : null} errorId={`${id}-err`}>
      {value && (
        <span className="relative before:absolute before:inset-x-0 before:inset-y-1.75 before:rounded-control before:bg-muted">
          <Input
            bare
            id={id}
            className="relative w-14 text-center"
            inputMode="numeric"
            autoComplete="off"
            maxLength={3}
            aria-label="間隔の数"
            aria-invalid={error || undefined}
            aria-describedby={error ? `${id}-err` : undefined}
            readOnly={disabled}
            value={text.value}
            onFocus={text.focus}
            onChange={(e) => {
              setText(e.target.value);
              setError(false);
            }}
            onBlur={() => {
              text.blur();
              commit();
            }}
          />
        </span>
      )}
      <NativeSelect
        id={`${id}-unit`}
        aria-label="間隔の単位"
        className="min-w-22"
        disabled={disabled}
        value={value?.unit ?? ""}
        onChange={(e) => {
          const unit = e.target.value as IntervalUnit | "";
          setError(false);
          if (unit === "") onChange(null);
          else onChange({ count: parseIntervalCount(text.value) ?? value?.count ?? 1, unit });
        }}
      >
        <option value="">なし</option>
        {INTERVAL_UNITS.map((u) => (
          <option key={u.value} value={u.value}>
            {u.label}ごと
          </option>
        ))}
      </NativeSelect>
    </Field>
  );
}

/** 打っている間だけ自分の下書きを見せ、打っていないときは保存された値(相手の変更を含む)に合わせる欄 */
export function useDraft(saved: string): [{ value: string; focus: () => void; blur: () => void }, (v: string) => void] {
  const [draft, setDraft] = useState(saved);
  const focused = useRef(false);
  useEffect(() => {
    if (!focused.current) setDraft(saved);
  }, [saved]);
  return [{ value: draft, focus: () => void (focused.current = true), blur: () => void (focused.current = false) }, setDraft];
}
