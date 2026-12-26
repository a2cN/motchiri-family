"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Group } from "@/components/stock/card";
import { choresHref } from "@/modules/chores/routes";
import type { Interval } from "@/modules/chores/types";
import { ChoreFrame, DueField, IntervalField, TitleField, useOnlineGuard } from "./bits";
import { useChores } from "./chores-provider";

/** やることの追加(CH-F01)。名前だけで足せる */
export function ChoreNewView() {
  const router = useRouter();
  const { store, snapshot } = useChores();
  const guard = useOnlineGuard();
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [dueOn, setDueOn] = useState<string | null>(null);
  const [interval, setInterval] = useState<Interval | null>(null);
  const add = () => {
    if (name.trim() === "") {
      setError("名前を入れてください");
      document.getElementById("chore-name")?.focus();
      return;
    }
    if (!guard() || !store.addChore({ name, dueOn, interval })) return;
    router.push(choresHref);
  };
  return (
    <ChoreFrame active="chores" noun="やること" backHref={choresHref} cancel title="やることの追加" titleHidden surface="grouped">
      <TitleField
        id="chore-name"
        label="名前"
        placeholder="例: 換気扇の掃除"
        value={name}
        error={error}
        onChange={(v) => {
          setName(v);
          setError(null);
        }}
      />
      <Group className="mt-5">
        <DueField id="chore-due" value={dueOn} today={snapshot.today} onChange={setDueOn} />
        <IntervalField id="chore-interval" value={interval} onChange={setInterval} />
      </Group>
      <Button type="button" className="mt-5 w-full" onClick={add}>
        追加する
      </Button>
    </ChoreFrame>
  );
}
