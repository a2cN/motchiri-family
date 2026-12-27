"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { ConfirmDelete, Sheet } from "@/components/ui/dialog";
import { DateField, Field, StateCard } from "@/components/stock/bits";
import { Group, GroupSection } from "@/components/stock/card";
import { NextIcon } from "@/components/stock/icons";
import { formatDay } from "@/modules/stock/dates";
import { dueCandidate, fullDay, logsOf } from "@/modules/chores/chores";
import { choresHref } from "@/modules/chores/routes";
import type { Chore, ChoreLog } from "@/modules/chores/types";
import { ChoreFrame, DueField, IntervalField, TitleField, useDraft, useOnlineGuard } from "./bits";
import { useChores } from "./chores-provider";
import { DoneSheet } from "./done-sheet";

// やることの編集と履歴(正典 docs/design/chores/ の 06・06b・07)。保存のボタンは無い(名前は欄を離れたとき、ほかは選んだとき)。
export function ChoreEditView() {
  const id = useSearchParams().get("id");
  const { snapshot } = useChores();
  const [leaving, setLeaving] = useState(false);
  const chore = snapshot.data.chores.find((c) => c.id === id);
  return (
    <ChoreFrame active="chores" noun="やること" backHref={choresHref} title="やることの編集" titleHidden surface="grouped" headerNote="自動で保存">
      {chore ? (
        <Editor key={chore.id} chore={chore} onLeave={() => setLeaving(true)} />
      ) : (
        !leaving && (
          <StateCard title="やることがありません" className="mt-4">
            左上の「‹」から、一覧に戻ってください。
          </StateCard>
        )
      )}
    </ChoreFrame>
  );
}

function Editor({ chore, onLeave }: { chore: Chore; onLeave: () => void }) {
  const router = useRouter();
  const { store, snapshot } = useChores();
  const guard = useOnlineGuard();
  const { offline, today, data } = snapshot;
  const [name, setName] = useDraft(chore.name);
  const [nameError, setNameError] = useState<string | null>(null);
  const [open, setOpen] = useState<"done" | "delete" | null>(null);
  const [log, setLog] = useState<ChoreLog | null>(null);
  const logs = logsOf(chore.id, data.logs);
  const candidate = dueCandidate(chore, data.logs);
  return (
    <>
      <TitleField
        id="chore-name"
        label="名前"
        value={name.value}
        error={nameError}
        readOnly={offline}
        onFocus={name.focus}
        onChange={(v) => {
          setName(v);
          setNameError(null);
        }}
        onBlur={() => {
          name.blur();
          const next = name.value.trim();
          if (next === "") setNameError("名前を入れてください");
          else {
            setName(next);
            if (next !== chore.name) store.updateChore(chore.id, { name: next });
          }
        }}
      />
      <Group className="mt-5">
        <DueField id="chore-due" value={chore.dueOn} today={today} readOnly={offline} onChange={(dueOn) => guard() && store.updateChore(chore.id, { dueOn })} />
        <IntervalField id="chore-interval" value={chore.interval} disabled={offline} onChange={(interval) => store.updateChore(chore.id, { interval })} />
      </Group>
      {candidate && (
        <div className="mx-4 flex items-center justify-between gap-3 type-note text-muted-foreground">
          <span>最後にやった日+間隔 = {formatDay(candidate, today)}</span>
          <Button type="button" variant="ghost" size="text" className="-mr-2" aria-disabled={offline || undefined} onClick={() => guard() && store.updateChore(chore.id, { dueOn: candidate })}>
            この日にする
          </Button>
        </div>
      )}
      <GroupSection title="やった日">
        <Group>
          {logs.map((l) => (
            <button
              key={l.id}
              type="button"
              aria-label={`${fullDay(l.doneOn)}の記録を直す`}
              className="press flex min-h-11.5 w-full items-center justify-between pr-3.5 text-left text-base outline-none focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
              onClick={() => guard() && setLog(l)}
            >
              {fullDay(l.doneOn)}
              <NextIcon className="text-muted-foreground" />
            </button>
          ))}
          <Button type="button" variant="ghost" size="text" className="h-11.5 w-full justify-start px-0 text-base" onClick={() => guard() && setOpen("done")}>
            ＋ 日付を指定して記録
          </Button>
        </Group>
      </GroupSection>
      <div className="mt-5 flex justify-center">
        <Button type="button" variant="danger" size="text" className="text-base" onClick={() => guard() && setOpen("delete")}>
          このやることを削除
        </Button>
      </div>
      <DoneSheet chore={open === "done" ? chore : null} onClose={() => setOpen(null)} />
      <LogSheet log={log} onClose={() => setLog(null)} />
      <ConfirmDelete
        open={open === "delete"}
        onClose={() => setOpen(null)}
        title={`「${chore.name}」を削除しますか`}
        onConfirm={() => {
          if (!guard()) return;
          onLeave();
          store.deleteChore(chore.id);
          router.push(choresHref);
        }}
      >
        やった日の記録も消えます。
        <br />
        元に戻せません。
      </ConfirmDelete>
    </>
  );
}

/** やった日を直す・消す(CH-F03)。期限は変えない */
function LogSheet({ log, onClose }: { log: ChoreLog | null; onClose: () => void }) {
  return log && <LogForm key={log.id} log={log} onClose={onClose} />;
}
function LogForm({ log, onClose }: { log: ChoreLog; onClose: () => void }) {
  const { store, snapshot } = useChores();
  const guard = useOnlineGuard();
  const [doneOn, setDoneOn] = useState(log.doneOn);
  const [confirming, setConfirming] = useState(false);
  const save = () => {
    if (!guard()) return;
    if (doneOn !== log.doneOn) store.updateLog(log, doneOn);
    onClose();
  };
  return (
    <Sheet
      open
      onClose={onClose}
      title="やった日を直す"
      action={
        <Button type="button" variant="ghost" size="text" onClick={save}>
          <span className="font-strong">保存</span>
        </Button>
      }
    >
      <Group>
        <Field label="やった日" htmlFor="log-on">
          <DateField id="log-on" value={doneOn} today={snapshot.today} onChange={(v) => v && setDoneOn(v)} />
        </Field>
      </Group>
      <div className="mt-5 flex justify-center">
        <Button type="button" variant="danger" size="text" className="text-base" onClick={() => setConfirming(true)}>
          この記録を削除
        </Button>
      </div>
      <ConfirmDelete
        open={confirming}
        onClose={() => setConfirming(false)}
        title={`${formatDay(log.doneOn, snapshot.today)}の記録を削除しますか`}
        onConfirm={() => {
          if (!guard()) return;
          store.deleteLog(log);
          onClose();
        }}
      >
        元に戻せません。
      </ConfirmDelete>
    </Sheet>
  );
}
