"use client";

import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { genreEmoji } from "@/modules/stock/emoji";
import { isMasterInUse, sortMasters } from "@/modules/stock/masters";
import { parseOriginQuery, stockHref } from "@/modules/stock/routes";
import type { Genre, Location, MasterKind, StockData, Unit } from "@/modules/stock/types";
import { Field, LocationSelect, MSG_OFFLINE, OfflineCard, loadStateBody, notify } from "./bits";
import { Group, GroupSection } from "./card";
import { Frame } from "./frame";
import { Pic, PlusIcon } from "./icons";
import { useStock, failureMessage } from "./stock-provider";

// マスタ(正典 docs/design/ui-refresh/)。ジャンル・場所・単位の追加・名前の変更・使っていない値の削除。
type Editing = { kind: MasterKind; id: string } | null;
type Master = Genre | Location | Unit;

const TITLE: Record<MasterKind, string> = { genre: "ジャンル", location: "場所", unit: "単位" };
const NEW_LABEL: Record<MasterKind, string> = { genre: "新しいジャンル", location: "新しい場所", unit: "新しい単位" };
const DUP = "同じ名前があります";
const KINDS = ["genre", "location", "unit"] as const;
const rowsOf = (kind: MasterKind, data: StockData): Master[] =>
  sortMasters<Master>(kind === "genre" ? data.genres : kind === "location" ? data.locations : data.units);

const NOTE: Partial<Record<MasterKind, string>> = {
  genre: "右の小さい字は、既定の場所。削除は、使っていないものだけに出ます。",
  unit: "追加した単位は「±で数える」になります。「変更」で切り替えられます。",
};

type Guard = (fn: () => void) => () => void;

export function MastersView() {
  const { store, snapshot } = useStock();
  const { load, connection, data } = snapshot;
  const { from } = parseOriginQuery(useSearchParams());
  const frame = { backHref: stockHref(from), active: "masters", title: "マスタ", surface: "grouped" } as const;
  const offline = connection === "offline";
  const [editing, setEditing] = useState<Editing>(null);
  const guard: Guard = (fn) => () => (offline ? notify(MSG_OFFLINE) : fn());

  const stateBody = loadStateBody({
    load, offline, noun: "マスタ", onRetry: () => store.reload(), className: "mt-4",
  });
  if (stateBody !== null) return <Frame {...frame}>{stateBody}</Frame>;

  const remove = (kind: MasterKind, id: string) => {
    const result = store.deleteMaster(kind, id);
    if (!result) return;
    if ("error" in result) {
      const name = rowsOf(kind, data).find((r) => r.id === id)?.name ?? "";
      return notify(failureMessage({ kind: "in_use", itemName: name }));
    }
    notify(result.label, { label: "元に戻す", onClick: result.undo });
  };

  return (
    <Frame {...frame}>
      {offline && <OfflineCard subject="マスタ" className="mt-3" />}
      <div className="mt-3">
        {KINDS.map((kind) => (
          <GroupSection key={kind} title={TITLE[kind]} note={NOTE[kind]} data-master={kind}>
            <Group>
              {rowsOf(kind, data).map((entry) => (
                <MasterRow
                  key={entry.id}
                  kind={kind}
                  entry={entry}
                  used={isMasterInUse(kind, entry.id, data)}
                  locations={rowsOf("location", data) as Location[]}
                  editing={editing}
                  setEditing={setEditing}
                  guard={guard}
                  onRemove={() => remove(kind, entry.id)}
                />
              ))}
              <AddRow kind={kind} guard={guard} />
            </Group>
          </GroupSection>
        ))}
      </div>
    </Frame>
  );
}

function MasterRow({
  kind, entry, used, locations, editing, setEditing, guard, onRemove,
}: {
  kind: MasterKind;
  entry: Master;
  used: boolean;
  locations: Location[];
  editing: Editing;
  setEditing: (e: Editing) => void;
  guard: Guard;
  onRemove: () => void;
}) {
  const { store } = useStock();
  const isEditing = editing?.kind === kind && editing.id === entry.id;
  const genre = kind === "genre" ? (entry as Genre) : null;
  const unit = kind === "unit" ? (entry as Unit) : null;
  const [name, setName] = useState(entry.name);
  const [loc, setLoc] = useState<string | null>(genre?.defaultLocationId ?? null);
  const [countable, setCountable] = useState(unit?.isCountable ?? true);
  const [error, setError] = useState<string | null>(null);
  const defaultLocationName = genre?.defaultLocationId ? (locations.find((l) => l.id === genre.defaultLocationId)?.name ?? "") : "";

  if (isEditing) {
    return (
      <div data-master-row="" className="py-2">
        <div className="pr-3.5">
          <Input
            aria-label={`${entry.name}の名前`}
            value={name}
            maxLength={100}
            autoComplete="off"
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? `master-err-${kind}` : undefined}
            onChange={(e) => {
              setName(e.target.value);
              setError(null);
            }}
          />
          {error && (
            <p id={`master-err-${kind}`} className="mt-1 type-note text-destructive">
              {error}
            </p>
          )}
        </div>
        {genre && (
          <Field label="既定の場所" htmlFor={`master-loc-${entry.id}`}>
            <LocationSelect id={`master-loc-${entry.id}`} aria-label={`${entry.name}の既定の場所`} value={loc} locations={locations} onPick={setLoc} />
          </Field>
        )}
        {unit && (
          <Field label="±で数える">
            <Switch checked={countable} onCheckedChange={setCountable} aria-label={`${entry.name}を±で数える`} />
          </Field>
        )}
        <div className="mt-2 flex items-center gap-2 pr-3.5">
          <Button
            type="button"
            className="h-11"
            onClick={guard(() => {
              if (name.trim() === "") return; // 空のままの保存は何も起きない(OD-stock-uiux-30 (4))
              const r = store.renameMaster(kind, entry.id, name);
              if (!r.ok) return r.error === "taken" ? setError(DUP) : undefined;
              if (genre && loc !== genre.defaultLocationId) store.setGenreDefaultLocation(entry.id, loc);
              if (unit && countable !== unit.isCountable) store.setUnitCountable(entry.id, countable);
              setEditing(null);
            })}
          >
            保存
          </Button>
          <Button type="button" variant="ghost" size="text" onClick={() => setEditing(null)}>
            やめる
          </Button>
        </div>
      </div>
    );
  }

  const sub = genre ? defaultLocationName || "場所なし" : unit ? (unit.isCountable ? "±で数える" : "打ち込む") : "";
  return (
    <div data-master-row="" className="flex min-h-12 items-center pr-1.5">
      {genre && (
        <Pic size="sm" className="mr-2.5">
          {genreEmoji(genre.name)}
        </Pic>
      )}
      <span className="min-w-0 flex-1 py-1 text-base break-words">
        <span>{entry.name}</span> {sub && <span className="text-xs text-muted-foreground">{sub}</span>}
      </span>
      {!used && (
        <Button type="button" variant="danger" size="text" aria-label={`${entry.name}を削除`} onClick={guard(onRemove)}>
          削除
        </Button>
      )}
      <Button
        type="button"
        variant="ghost"
        size="text"
        aria-label={`${entry.name}を変更`}
        onClick={guard(() => {
          setName(entry.name);
          setLoc(genre?.defaultLocationId ?? null);
          setCountable(unit?.isCountable ?? true);
          setError(null);
          setEditing({ kind, id: entry.id });
        })}
      >
        変更
      </Button>
    </div>
  );
}

function AddRow({ kind, guard }: { kind: MasterKind; guard: Guard }) {
  const { store } = useStock();
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const id = `master-add-${kind}`;
  return (
    <div>
      <form
        className="flex min-h-11.5 items-center gap-2.5 pr-1.5"
        onSubmit={(event) => {
          event.preventDefault();
          guard(() => {
            if (name.trim() === "") return;
            const r = store.addMaster(kind, name);
            if (!r.ok) return r.error === "taken" ? setError(DUP) : undefined;
            setName("");
          })();
        }}
      >
        <PlusIcon className="text-accent-strong" />
        <Label htmlFor={id} className="sr-only">
          {NEW_LABEL[kind]}
        </Label>
        <Input
          bare
          id={id}
          value={name}
          maxLength={100}
          autoComplete="off"
          enterKeyHint="done"
          placeholder={NEW_LABEL[kind]}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${id}-err` : undefined}
          onChange={(e) => {
            setName(e.target.value);
            setError(null);
          }}
        />
        {name.trim() !== "" && (
          <Button type="submit" variant="ghost" size="text" className="font-strong">
            追加
          </Button>
        )}
      </form>
      {error && (
        <p id={`${id}-err`} className="pr-3.5 pb-2 type-note text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}
