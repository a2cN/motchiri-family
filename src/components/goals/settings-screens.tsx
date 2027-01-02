"use client";

import { AlertDialog } from "@base-ui/react/alert-dialog";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { notify } from "@/components/stock/bits";
import { Group } from "@/components/stock/card";
import { PlusIcon } from "@/components/stock/icons";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { createCalendar, deleteCalendar, renameCalendar, saveStamp, setCalendarArchived, setStampDeleted, setTarget } from "@/lib/supabase/goals";
import { lastEmoji, monthOf, parsePoints, signed, targetFor } from "@/modules/goals/logic";
import { EMOJI_CHOICES, HEALTH_STAMPS, HEALTH_TARGET } from "@/modules/goals/template";
import type { Calendar, Stamp, StampInput } from "@/modules/goals/types";
import { GoalsFrame, HREF } from "./frame";
import { recordsOf, useGoals } from "./provider";

const NAME_INPUT = "block h-11.5 w-full border-b border-input bg-transparent text-2xl font-heading text-foreground outline-none placeholder:text-muted-foreground focus-visible:border-ring";
const HINT = "mx-4 mt-1 mb-5 type-note text-muted-foreground";
const GroupTitle = ({ children }: { children: React.ReactNode }) => <h2 className="mx-4 mt-4 mb-1.5 type-note font-strong text-muted-foreground">{children}</h2>;
const ROW = "flex min-h-12.5 w-full items-center gap-2.5 pr-3.5 text-left";

function NameField({ value, onChange, onBlur, placeholder }: { value: string; onChange: (v: string) => void; onBlur?: () => void; placeholder?: string }) {
  return (
    <label className="mx-1 mt-2 mb-5 block text-xs text-muted-foreground">
      名前
      <input className={NAME_INPUT} maxLength={30} value={value} placeholder={placeholder} autoComplete="off" onChange={(e) => onChange(e.target.value)} onBlur={onBlur} />
    </label>
  );
}
function PointsField({ label, value, onChange, onBlur }: { label: string; value: string; onChange: (v: string) => void; onBlur?: () => void }) {
  return (
    <span className="flex items-center gap-1.5">
      <Input aria-label={label} inputMode="numeric" maxLength={5} autoComplete="off" className="w-23 text-center" value={value} onChange={(e) => onChange(e.target.value)} onBlur={onBlur} />点
    </span>
  );
}
const ErrorText = ({ children }: { children: string }) => (
  <p role="alert" className="mx-4 my-2 text-sm text-destructive">{children}</p>
);

function StampRow({ stamp }: { stamp: StampInput }) {
  return (
    <>
      <span aria-hidden="true" className="w-7.5 text-center" style={{ fontSize: 22 }}>{stamp.emoji}</span>
      <span className="min-w-0 flex-1 break-words">{stamp.name}</span>
      <b className="font-strong">{signed(stamp.points)}</b>
    </>
  );
}

// ---- 作る ----
export function NewScreen() {
  const { householdId, act, select } = useGoals();
  const router = useRouter();
  const [name, setName] = useState("");
  const [kind, setKind] = useState<"template" | "empty">("template");
  const [goal, setGoal] = useState(String(HEALTH_TARGET));
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const id = useRef<string | null>(null);
  const create = async () => {
    const target = parsePoints(goal, 9999);
    if (!name.trim()) return setError("名前を入れてください");
    if (target === null) return setError("目標は 1〜9999 の数を入れてください");
    setSaving(true);
    setError(null);
    // 返事だけ失われて押し直しても、同じ id なら2つにならない
    const mine = (id.current ??= crypto.randomUUID());
    const ok = await act({ run: () => createCalendar(householdId, mine, name.trim(), target, kind === "template" ? HEALTH_STAMPS : []), onFail: setError });
    if (!ok) return setSaving(false);
    select(mine);
    router.replace(HREF.cal);
  };
  return (
    <GoalsFrame back={{ href: HREF.cal, label: "キャンセル" }} grouped narrow onPick={(c) => { select(c); router.push(HREF.cal); }}>
      <h1 className="px-1 type-title">新しいカレンダー</h1>
      <NameField value={name} placeholder="例: 健康" onChange={(v) => { setName(v); setError(null); }} />
      <GroupTitle>始め方</GroupTitle>
      <ToggleGroup
        aria-label="始め方"
        className="mb-3"
        value={[kind]}
        onValueChange={(v) => {
          const next = v[0] as typeof kind | undefined;
          if (!next || next === kind) return;
          setKind(next);
          setGoal(next === "template" ? String(HEALTH_TARGET) : "");
          setError(null);
        }}
      >
        <ToggleGroupItem value="template">健康のひな形</ToggleGroupItem>
        <ToggleGroupItem value="empty">空</ToggleGroupItem>
      </ToggleGroup>
      <Group>
        <div className="flex min-h-13 items-center justify-between pr-3.5">
          <span>月の目標</span>
          <PointsField label="月の目標" value={goal} onChange={(v) => { setGoal(v); setError(null); }} />
        </div>
      </Group>
      {error && <ErrorText>{error}</ErrorText>}
      <p className={HINT}>目標は、あとから変えられます。</p>
      <Button type="button" className="w-full" disabled={saving} onClick={() => void create()}>
        {saving ? "保存しています" : "カレンダーを作る"}
      </Button>
      {kind === "template" ? (
        <>
          <GroupTitle>入るスタンプ({HEALTH_STAMPS.length}個)</GroupTitle>
          <Group>
            {HEALTH_STAMPS.map((s) => (
              <div key={s.name} className={ROW}>
                <StampRow stamp={s} />
              </div>
            ))}
          </Group>
        </>
      ) : (
        <p className={HINT}>スタンプは、作ったあとに足します。</p>
      )}
    </GoalsFrame>
  );
}

// ---- 削除の確認 ----
function DeleteDialog({ calendar, onClose, onDeleted }: { calendar: Calendar | null; onClose: () => void; onDeleted?: () => void }) {
  const { data, act } = useGoals();
  return (
    <AlertDialog.Root open={calendar !== null} onOpenChange={(o) => !o && onClose()}>
      <AlertDialog.Portal>
        <AlertDialog.Backdrop className="fixed inset-0 z-40 bg-overlay" />
        <AlertDialog.Popup className="fixed top-1/2 left-1/2 z-50 w-[calc(100%-3rem)] max-w-83 -translate-x-1/2 -translate-y-1/2 rounded-lg bg-popover p-5 text-popover-foreground shadow-menu outline-none">
          {calendar && (
            <>
              <AlertDialog.Title className="text-lg font-strong break-words">「{calendar.name}」を削除しますか?</AlertDialog.Title>
              <AlertDialog.Description className="mt-1.5 mb-3.5 type-section">
                記録 {recordsOf(data, calendar.id)}件も消え、元に戻せません。残したいときは「しまう」を使ってください。
              </AlertDialog.Description>
              <Button
                type="button"
                className="w-full bg-destructive text-background"
                onClick={async () => {
                  onClose();
                  if (await act({ run: () => deleteCalendar(calendar.id) })) onDeleted?.();
                }}
              >
                削除する
              </Button>
              <AlertDialog.Close render={<Button type="button" variant="ghost" className="mt-1 w-full" />}>やめる</AlertDialog.Close>
            </>
          )}
        </AlertDialog.Popup>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  );
}

// ---- 設定(作った人だけ) ----
function Settings({ calendar }: { calendar: Calendar }) {
  const { data, today, act, select } = useGoals();
  const router = useRouter();
  const current = targetFor(data.targets[calendar.id] ?? [], monthOf(today));
  const [name, setName] = useState<string | null>(null);
  const [goal, setGoal] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<Calendar | null>(null);
  const bad = goal !== null && parsePoints(goal, 9999) === null;
  const saveName = async () => {
    const next = name?.trim();
    if (next && next !== calendar.name) await act({ run: () => renameCalendar(calendar.id, next) });
    setName(null);
  };
  const saveGoal = async () => {
    const points = goal === null ? null : parsePoints(goal, 9999);
    if (points === null) return;
    if (points !== current) await act({ run: () => setTarget(calendar.id, points) });
    setGoal(null);
  };
  const stow = async () => {
    router.replace(HREF.cal);
    if (await act({ run: () => setCalendarArchived(calendar.id, true) })) {
      notify(`「${calendar.name}」をしまいました`, {
        label: "元に戻す",
        onClick: () => void act({ run: () => setCalendarArchived(calendar.id, false) }).then((ok) => ok && select(calendar.id)),
      });
    }
  };
  const stamps = data.stamps.filter((s) => s.calendarId === calendar.id && !s.deleted);
  return (
    <>
      <h1 className="sr-only">カレンダーの設定</h1>
      <NameField value={name ?? calendar.name} onChange={setName} onBlur={() => void saveName()} />
      <Group>
        <div className="flex min-h-13 items-center justify-between pr-3.5">
          <span>今月の目標</span>
          <PointsField label="今月の目標" value={goal ?? String(current)} onChange={setGoal} onBlur={() => void saveGoal()} />
        </div>
      </Group>
      {bad && <ErrorText>1〜9999 の数を入れてください</ErrorText>}
      <p className={HINT}>来月からも同じ目標を使います。過去の月の目標は変わりません。</p>
      <GroupTitle>スタンプ</GroupTitle>
      <Group>
        {stamps.map((s) => (
          <Link key={s.id} href={HREF.stamp(s.id)} className={`${ROW} press no-underline`}>
            <StampRow stamp={s} />
          </Link>
        ))}
        <Link href={HREF.stamp("new")} className={`${ROW} press text-accent-strong no-underline`}>
          <PlusIcon />
          スタンプを足す
        </Link>
      </Group>
      <div className="h-4" />
      <Group>
        <button type="button" className={`${ROW} press`} onClick={() => void stow()}>しまう</button>
      </Group>
      <p className={HINT}>「過去のカレンダー」に移します。記録は残り、いつでも戻せます。</p>
      <Button type="button" variant="danger" className="w-full" onClick={() => setDeleting(calendar)}>このカレンダーを削除</Button>
      <DeleteDialog calendar={deleting} onClose={() => setDeleting(null)} onDeleted={() => router.replace(HREF.cal)} />
    </>
  );
}

export function SettingsScreen() {
  const { calendar, userId, select } = useGoals();
  const router = useRouter();
  const own = calendar && calendar.ownerId === userId;
  return (
    <GoalsFrame back={{ href: HREF.cal, label: calendar?.name ?? "もどる" }} grouped narrow onPick={(c) => { select(c); router.push(HREF.cal); }} actions={<span className="pr-1 type-note text-muted-foreground">自動で保存</span>}>
      {own && <Settings key={calendar.id} calendar={calendar} />}
    </GoalsFrame>
  );
}

// ---- スタンプの編集 ----
function StampForm({ calendar, stamp }: { calendar: Calendar; stamp: Stamp | null }) {
  const { householdId, act } = useGoals();
  const router = useRouter();
  const [name, setName] = useState(stamp?.name ?? "");
  const [emoji, setEmoji] = useState(stamp?.emoji ?? "🧘");
  const [sign, setSign] = useState(stamp && stamp.points < 0 ? -1 : 1);
  const [size, setSize] = useState(String(Math.abs(stamp?.points ?? 5)));
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const id = useRef<string | null>(null);
  const save = async () => {
    const points = parsePoints(size, 100);
    if (!name.trim()) return setError("名前を入れてください");
    if (!emoji) return setError("絵文字を1つ入れてください");
    if (points === null) return setError("点は 1〜100 の数を入れてください");
    setSaving(true);
    setError(null);
    const mine = stamp?.id ?? (id.current ??= crypto.randomUUID());
    const ok = await act({ run: () => saveStamp(householdId, calendar.id, mine, { emoji, name: name.trim(), points: points * sign }, !stamp), onFail: setError });
    if (!ok) return setSaving(false);
    router.replace(HREF.set);
  };
  const remove = async () => {
    if (!stamp) return;
    router.replace(HREF.set);
    if (await act({ run: () => setStampDeleted(stamp.id, true) })) {
      notify("スタンプを削除しました", { label: "元に戻す", onClick: () => void act({ run: () => setStampDeleted(stamp.id, false) }) });
    }
  };
  return (
    <>
      <h1 className="sr-only">{stamp ? "スタンプの編集" : "スタンプを足す"}</h1>
      <NameField value={name} placeholder="例: ストレッチ" onChange={(v) => { setName(v); setError(null); }} />
      <GroupTitle>絵</GroupTitle>
      <Group>
        <div className="flex min-h-13 items-center justify-between pr-3.5">
          <span>絵文字1つ</span>
          <Input aria-label="絵文字" className="w-23 text-center" value={emoji} onChange={(e) => { setEmoji(lastEmoji(e.target.value)); setError(null); }} />
        </div>
      </Group>
      <div className="flex flex-wrap gap-1.5 pt-1 pb-3.5">
        {EMOJI_CHOICES.map((e) => (
          <button key={e} type="button" aria-label={e} aria-pressed={e === emoji} onClick={() => { setEmoji(e); setError(null); }} className="press size-11.5 rounded-control bg-card text-2xl outline-none focus-visible:outline-2 focus-visible:outline-ring aria-pressed:inset-ring-2 aria-pressed:inset-ring-accent-strong">
            {e}
          </button>
        ))}
      </div>
      <GroupTitle>点</GroupTitle>
      <Group>
        <div className="flex min-h-13 items-center justify-between gap-2 pr-3.5">
          <ToggleGroup aria-label="加点か減点か" className="w-40" value={[String(sign)]} onValueChange={(v) => v[0] && setSign(Number(v[0]))}>
            <ToggleGroupItem value="1">加点</ToggleGroupItem>
            <ToggleGroupItem value="-1">減点</ToggleGroupItem>
          </ToggleGroup>
          <PointsField label="点の大きさ" value={size} onChange={(v) => { setSize(v); setError(null); }} />
        </div>
      </Group>
      {error && <ErrorText>{error}</ErrorText>}
      <p className={HINT}>点を変えても、過去の記録の点は変わりません。名前と絵は、過去の記録にも反映します。</p>
      <Button type="button" className="w-full" disabled={saving} onClick={() => void save()}>
        {saving ? "保存しています" : stamp ? "保存する" : "スタンプを足す"}
      </Button>
      {stamp && (
        <>
          <Button type="button" variant="danger" className="mt-2 w-full" onClick={() => void remove()}>このスタンプを削除</Button>
          <p className={`${HINT} text-center`}>過去の記録と点は残ります。</p>
        </>
      )}
    </>
  );
}

export function StampScreen({ id }: { id: string | null }) {
  const { calendar, data, userId, select } = useGoals();
  const router = useRouter();
  const stamp = data.stamps.find((s) => s.id === id && s.calendarId === calendar?.id && !s.deleted) ?? null;
  const ready = calendar && calendar.ownerId === userId && (id === "new" || stamp);
  return (
    <GoalsFrame back={{ href: HREF.set, label: "設定" }} grouped narrow onPick={(c) => { select(c); router.push(HREF.cal); }}>
      {ready && <StampForm key={id} calendar={calendar} stamp={id === "new" ? null : stamp} />}
    </GoalsFrame>
  );
}

// ---- 過去のカレンダー(しまったもの) ----
export function PastScreen() {
  const { data, userId, act, select } = useGoals();
  const router = useRouter();
  const [deleting, setDeleting] = useState<Calendar | null>(null);
  const list = data.calendars.filter((c) => c.archivedAt);
  return (
    <GoalsFrame back={{ href: HREF.cal, label: "がんばる" }} grouped narrow onPick={(c) => { select(c); router.push(HREF.cal); }}>
      <h1 className="px-1 type-title">過去のカレンダー</h1>
      <div className="h-2.5" />
      {list.length === 0 && <p className="px-1 py-2.5 text-sm text-muted-foreground">過去のカレンダーはありません。</p>}
      <ul className="grid gap-2">
        {list.map((c) => (
          <li key={c.id}>
            <Group>
              <div className="flex min-h-14 items-center gap-1 pr-2">
                <span className="min-w-0 flex-1 break-words">
                  {c.name}
                  <small className="block type-note text-muted-foreground">記録 {recordsOf(data, c.id)}件</small>
                </span>
                {c.ownerId === userId && (
                  <>
                    <Button type="button" variant="ghost" size="text" onClick={async () => { if (await act({ run: () => setCalendarArchived(c.id, false) })) notify("カレンダーを戻しました"); }}>戻す</Button>
                    <Button type="button" variant="danger" size="text" onClick={() => setDeleting(c)}>削除</Button>
                  </>
                )}
              </div>
            </Group>
          </li>
        ))}
      </ul>
      <DeleteDialog calendar={deleting} onClose={() => setDeleting(null)} />
    </GoalsFrame>
  );
}
