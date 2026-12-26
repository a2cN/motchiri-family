"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Sheet } from "@/components/ui/dialog";
import { DateField, Field } from "@/components/stock/bits";
import { Group } from "@/components/stock/card";
import { intervalText, nextDue } from "@/modules/chores/chores";
import type { Chore } from "@/modules/chores/types";
import { DueField, useOnlineGuard } from "./bits";
import { useChores } from "./chores-provider";

/** 「やった」の記録(CH-F02)。やった日(最初は今日)と、次の期限を聞く */
export function DoneSheet({ chore, onClose }: { chore: Chore | null; onClose: () => void }) {
  return (
    <Sheet open={chore !== null} onClose={onClose} title="やった記録">
      {chore && <DoneForm chore={chore} onClose={onClose} />}
    </Sheet>
  );
}

function DoneForm({ chore, onClose }: { chore: Chore; onClose: () => void }) {
  const { store, snapshot } = useChores();
  const guard = useOnlineGuard();
  const { today, data } = snapshot;
  const [doneOn, setDoneOn] = useState(today);
  // 自分で決めた期限。決めるまでは、やった日に合わせて候補が変わる
  const [picked, setPicked] = useState<{ due: string | null } | null>(null);
  const suggested = nextDue(chore, doneOn, data.logs);
  const due = picked ? picked.due : suggested;
  const fromInterval = !picked && chore.interval !== null && due !== null && due !== chore.dueOn;
  return (
    <>
      <p className="mx-4 mb-2.5 font-strong break-words">{chore.name}</p>
      <Group>
        <Field label="やった日" htmlFor="done-on">
          <DateField id="done-on" value={doneOn} today={today} onChange={(v) => v && setDoneOn(v)} />
          {doneOn === today && <span className="text-muted-foreground">今日</span>}
        </Field>
      </Group>
      <Group className="mt-5">
        <DueField id="done-next" label="次の期限" value={due} today={today} onChange={(v) => setPicked({ due: v })} />
      </Group>
      <p className="mx-4 mt-1.5 min-h-4.5 text-xs text-muted-foreground">
        {fromInterval && chore.interval ? `やった日+${intervalText(chore.interval)}を入れています` : due === null ? "空のままでも記録できます" : ""}
      </p>
      <Button
        type="button"
        className="mt-5 w-full"
        onClick={() => {
          if (!guard()) return;
          store.recordDone(chore.id, doneOn, due);
          onClose();
        }}
      >
        記録する
      </Button>
    </>
  );
}
