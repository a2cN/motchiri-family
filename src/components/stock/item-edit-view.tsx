"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { expiryStatus, expiryWord } from "@/modules/stock/dates";
import { itemEmoji } from "@/modules/stock/emoji";
import { trackingDefaults, totalQuantity } from "@/modules/stock/items";
import { toRestockUi } from "@/modules/stock/restock";
import { LEVEL_SYMBOL } from "@/modules/stock/levels";
import { formatQuantity, parseQuantity, stepQuantity } from "@/modules/stock/quantity";
import { backHrefForEdit, parseItemEditQuery } from "@/modules/stock/routes";
import { supplyGenres } from "@/modules/stock/supply";
import type { Item, ItemStock, StockData, StockLevel } from "@/modules/stock/types";
import { cn } from "cn";
import {
  DateField, DisclosureRow, Field, GroupField, LevelSegments, LocationSelect, MSG_OFFLINE, NativeSelect, OfflineCard, QUANTITY_ERROR, QtyField, StateCard, SupplyGenreField,
  UnitSelect, loadStateBody, notify,
} from "./bits";
import { Group, GroupSection } from "./card";
import { Frame } from "./frame";
import { Pic } from "./icons";
import { useLookup } from "./lookup";
import { RestockField, defaultRestockForm, restockUiFromForm, toRestockForm, type RestockForm } from "./restock-field";
import { useStock } from "./stock-provider";

// 品物の編集(正典 docs/design/ui-refresh/)。上から: 絵と品物名 / 在庫(残量)/ 品物の設定 / 削除。
// 日用品: 設定にジャンル(入力欄 + 候補)と備考、在庫は数だけの 1 行、残量に場所は無い。
// 保存のボタンは無い(品物名はフォーカスが外れたとき、ほかは選んだとき)。管理のしかたを変えるときだけパネルの「変える」で確定する。
// 開く品物は ?id=、来た元は &from=stock|supply|items(30_architecture.md D-18・M-11・S-10。組み立てと読み取りは routes.ts)。

export function ItemEditView() {
  const params = useSearchParams();
  const query = parseItemEditQuery(params);
  const { id, from } = query;
  const back = backHrefForEdit(query);
  const { store, snapshot } = useStock();
  const { load, connection, data } = snapshot;
  const offline = connection === "offline";
  const [leaving, setLeaving] = useState(false);
  const item = id ? data.items.find((i) => i.id === id) : undefined;

  const stateBody = loadStateBody({ load, offline, noun: "品物と在庫", onRetry: () => store.reload(), className: "mt-4" });
  let body: React.ReactNode;
  if (stateBody !== null) {
    body = stateBody;
  } else if (leaving) {
    body = null;
  } else if (!item) {
    body = (
      <StateCard title="品物がありません" className="mt-4">
        {from === "items" ? "左上の「‹」から、品物の一覧に戻ってください。" : from === "supply" ? "左上の「‹」から、日用品の一覧に戻ってください。" : "左上の「‹」から、食材の一覧に戻ってください。"}
      </StateCard>
    );
  } else {
    body = <Editor key={item.id} item={item} data={data} offline={offline} back={back} onLeave={() => setLeaving(true)} />;
  }
  return (
    <Frame backHref={back} active={from} title="品物の編集" titleHidden surface="grouped" headerNote="自動で保存">
      {body}
    </Frame>
  );
}

function Editor({ item, data, offline, back, onLeave }: { item: Item; data: StockData; offline: boolean; back: string; onLeave: () => void }) {
  const router = useRouter();
  const { store } = useStock();
  const lookup = useLookup(data);
  const guard = guardOf(offline);
  // 相手が管理のしかたを変えたら、開いているパネルは黙って閉じる(OD-stock-master-02 (4))。パネルを開いたときの管理のしかたを覚えておく
  const [panelFor, setPanelFor] = useState<Item["tracking"] | null>(null);
  const panel = panelFor === item.tracking;
  const setPanel = (open: boolean) => setPanelFor(open ? item.tracking : null);

  const remove = () => {
    const handle = store.deleteItem(item.id);
    if (!handle) return;
    onLeave();
    router.push(back);
    notify(handle.label, { label: "元に戻す", onClick: handle.undo });
  };

  const stocks = data.stocks.filter((s) => s.itemId === item.id);
  const isCount = item.tracking === "count";
  const unit = lookup.unitName(item);
  return (
    <>
      <NameField item={item} offline={offline} pic={itemEmoji(item.name, lookup.genreName(item), item.itemKind)} />
      {offline && <OfflineCard subject="品物と在庫" className="mt-4" />}
      {isCount ? (
        <GroupSection title="在庫" aside={`合計 ${formatQuantity(totalQuantity(item.id, data))}${unit}`} className="mt-5 first:mt-5">
          <Group>
            {item.itemKind === "supply" ? (
              <SupplyBlock item={item} data={data} offline={offline} lookup={lookup} />
            ) : stocks.length === 0 ? (
              <p className="py-3 text-muted-foreground">在庫はありません</p>
            ) : (
              <CountBlocks item={item} stocks={stocks} offline={offline} lookup={lookup} />
            )}
          </Group>
        </GroupSection>
      ) : (
        <GroupSection title="残量">
          <LevelCard item={item} offline={offline} lookup={lookup} />
        </GroupSection>
      )}
      <GroupSection title="品物の設定">
        <Group>
          <Field label="いつもの">
            <Switch aria-label="いつもの" checked={item.isRegular} aria-disabled={offline || undefined} onCheckedChange={(v) => guard(() => store.setRegular(item.id, v))()} />
          </Field>
          <RestockEditor item={item} unit={unit} offline={offline} />
          <GenreRow item={item} data={data} offline={offline} lookup={lookup} />
          {isCount && (
            <Field label="単位" htmlFor="edit-unit">
              <UnitSelect id="edit-unit" value={item.unitId ?? ""} units={lookup.units} aria-disabled={offline || undefined} onPick={(id) => guard(() => store.setItemUnit(item.id, id))()} />
            </Field>
          )}
          <DisclosureRow label="管理のしかた" value={isCount ? "数で管理" : "残量で管理"} open={panel} disabled={offline} onToggle={guard(() => setPanel(!panel))}>
            <TrackingPanel item={item} data={data} lookup={lookup} onClose={() => setPanel(false)} onDone={() => setPanel(false)} />
          </DisclosureRow>
          <Field label="種別">
            <span className="text-muted-foreground">{item.itemKind === "food" ? "食材" : "日用品"}</span>
          </Field>
          {item.itemKind === "supply" && <NoteField item={item} offline={offline} />}
        </Group>
        <p className="mx-4 mt-1.5 text-xs text-muted-foreground">「いつもの」は、買い物リストの「いつもの・減ったものを追加」で載ります。</p>
      </GroupSection>
      <GroupSection note="在庫と買い物リストからも消えます">
        <Button type="button" variant="danger" className="w-full bg-card" aria-disabled={offline || undefined} onClick={guard(remove)}>
          品物を削除
        </Button>
      </GroupSection>
    </>
  );
}

/** 絵と品物名。この画面の題名の代わり */
function NameField({ item, offline, pic }: { item: Item; offline: boolean; pic: string }) {
  const { store } = useStock();
  const [draft, setDraft] = useState(item.name);
  const [nameError, setNameError] = useState<string | null>(null);
  const focused = useRef(false);
  // 相手が名前を変えたときは、打っていなければ追従する
  useEffect(() => {
    if (!focused.current) setDraft(item.name);
  }, [item.name]);
  return (
    <div className="mt-2 flex items-center gap-3 px-1">
      <span className="flex size-15 shrink-0 items-center justify-center rounded-lg bg-card">
        <Pic size="xl">{pic}</Pic>
      </span>
      <div className="min-w-0 flex-1">
        <Label htmlFor="edit-name" className="text-xs text-muted-foreground">
          品物名
        </Label>
        <Input
          bare
          id="edit-name"
          className="rounded-none border-b border-input text-2xl font-heading"
          value={draft}
          maxLength={100}
          autoComplete="off"
          enterKeyHint="done"
          readOnly={offline}
          aria-invalid={nameError ? true : undefined}
          aria-describedby={nameError ? "edit-name-err" : undefined}
          onFocus={() => {
            focused.current = true;
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.nativeEvent.isComposing) e.currentTarget.blur();
          }}
          onChange={(e) => {
            setDraft(e.target.value);
            setNameError(null);
          }}
          onBlur={() => {
            focused.current = false;
            if (offline) return;
            const r = store.renameItem(item.id, draft);
            if (!r.ok) setNameError(r.error === "empty" ? "品物名を入れてください" : r.error === "taken" ? "同じ名前の品物があります" : null);
            else setDraft(draft.trim());
          }}
        />
        {nameError && (
          <p id="edit-name-err" className="mt-1 type-note text-destructive">
            {nameError}
          </p>
        )}
      </div>
    </div>
  );
}

/** ジャンル。食材はマスタから選ぶ、日用品は自由入力 + 候補 */
function GenreRow({ item, data, offline, lookup }: { item: Item; data: StockData; offline: boolean; lookup: Lookup }) {
  const { store } = useStock();
  const guard = guardOf(offline);
  // 日用品のジャンルも、保存された値(自分の保存・相手の変更)に追従する。相手の変更では候補も変わる(使われなくなった語は消える)
  const [draft, setDraft] = useDraft(item.supplyGenre ?? "");
  const candidates = useMemo(() => supplyGenres(data), [data]);
  if (item.itemKind === "supply") {
    return <SupplyGenreField id="edit-genre" value={draft} readOnly={offline} candidates={candidates} onChange={setDraft} onCommit={(g) => !offline && store.setItemSupplyGenre(item.id, g)} />;
  }
  return (
    <Field label="ジャンル" htmlFor="edit-genre">
      <NativeSelect id="edit-genre" value={item.genreId ?? ""} aria-disabled={offline || undefined} onChange={(e) => guard(() => store.setItemGenre(item.id, e.target.value))()}>
        {lookup.genres.map((g) => (
          <option key={g.id} value={g.id}>
            {g.name}
          </option>
        ))}
      </NativeSelect>
    </Field>
  );
}

function NoteField({ item, offline }: { item: Item; offline: boolean }) {
  const { store } = useStock();
  const [draft, setDraft] = useDraft(item.note ?? "");
  return (
    <div className="py-2.5 pr-3.5">
      <Label htmlFor="edit-note" className="mb-1">
        備考
      </Label>
      <Textarea id="edit-note" className="min-h-14" value={draft} readOnly={offline} onChange={(e) => setDraft(e.target.value)} onBlur={() => !offline && store.setItemNote(item.id, draft)} />
    </div>
  );
}

// 補充の目安(R3-9。docs/design/stock-shopping/)。選び直したとき・数の欄を離れたときに保存する(保存のボタンは無い)。電波が無いときは変えられない
function RestockEditor({ item, unit, offline }: { item: Item; unit: string; offline: boolean }) {
  const { store } = useStock();
  const saved = toRestockForm(toRestockUi(item));
  const key = `${saved.mode}:${saved.n}`;
  const [draft, setDraft] = useState<{ key: string; form: RestockForm } | null>(null);
  // 保存された値が変わったら(自分の保存・相手の変更)下書きを捨てて、その値にそろえる
  const shown = draft && draft.key === key ? draft.form : saved;
  return (
    <RestockField
      idPrefix="edit-restock"
      tracking={item.tracking}
      unit={unit}
      value={shown}
      readOnly={offline}
      onChange={(next) => (offline ? notify(MSG_OFFLINE) : setDraft({ key, form: next }))}
      onCommit={(next) => {
        if (offline || next.error) return;
        const ui = restockUiFromForm(next);
        if (ui) store.setRestock(item.id, ui);
      }}
    />
  );
}

// 管理のしかたを変えるパネル(新しい管理のしかたの補充の目安も選ぶ。docs/design/stock-shopping/)
function TrackingPanel({
  item, data, lookup, onClose, onDone,
}: {
  item: Item; data: StockData; lookup: Lookup; onClose: () => void; onDone: () => void;
}) {
  const { store } = useStock();
  const toLevel = item.tracking === "count";
  const defaults = trackingDefaults(item, data);
  const stocks = data.stocks.filter((s) => s.itemId === item.id);
  const [level, setLevel] = useState<StockLevel>(defaults.level);
  const [unitId, setUnitId] = useState<string | null>(defaults.unitId);
  const [unitError, setUnitError] = useState(false);
  const [qty, setQty] = useState<{ text: string; error: string | null }>({ text: defaults.quantityText, error: null });
  const [restock, setRestock] = useState<RestockForm>(() => defaultRestockForm(toLevel ? "level" : "count"));
  const bodyRef = useRef<HTMLDivElement>(null);
  useEffect(() => bodyRef.current?.focus(), []);
  const unit = unitId ? lookup.units.find((u) => u.id === unitId) : undefined;

  const apply = () => {
    let input: Parameters<typeof store.changeTracking>[1];
    const restockUi = restockUiFromForm(restock);
    if (!restockUi) {
      setRestock({ ...restock, error: restock.error ?? QUANTITY_ERROR.not_positive });
      return;
    }
    if (toLevel) {
      input = { to: "level", level, restock: restockUi };
    } else {
      let bad = false;
      if (!unitId) {
        setUnitError(true);
        bad = true;
      }
      const r = parseQuantity(qty.text, "non_negative");
      if (!r.ok) {
        setQty({ text: qty.text, error: QUANTITY_ERROR[r.error] });
        bad = true;
      }
      if (bad || !r.ok || !unitId) return;
      input = { to: "count", unitId, quantity: r.value, restock: restockUi };
    }
    const handle = store.changeTracking(item.id, input);
    if (handle) notify(handle.label, { label: "元に戻す", onClick: handle.undo });
    onDone();
  };

  return (
    <div className="rounded-field bg-grouped px-3 py-2.5">
      <div ref={bodyRef} tabIndex={-1} className="type-note outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">
        <strong className="block text-sm font-strong">{toLevel ? "残量で管理に変える" : "数で管理に変える"}</strong>
        {toLevel
          ? `在庫 ${stocks.length}件(合計 ${formatQuantity(totalQuantity(item.id, data))} ${lookup.unitName(item)})は消えて、残量になります。`
          : `今の残量(${LEVEL_SYMBOL[item.stockLevel ?? "full"]})の代わりに、数を入れます。`}
      </div>
      <Group className="mt-2.5 pl-3">
        {toLevel ? (
          <GroupField label="残量">
            <LevelSegments label="変えたあとの残量" value={level} onChange={setLevel} />
          </GroupField>
        ) : (
          <GroupField label="個数" error={unitError ? "単位を選んでください" : null} errorId="edit-panel-unit-err">
            <QtyField
              id="edit-panel-qty"
              label="個数"
              value={qty.text}
              unit={
                <UnitSelect
                  aria-label="パネルの単位"
                  value={unitId ?? ""}
                  units={lookup.units}
                  aria-invalid={unitError || undefined}
                  onPick={(id) => {
                    setUnitId(id);
                    setUnitError(false);
                  }}
                />
              }
              steppers={unit?.isCountable ?? true}
              error={qty.error}
              onChange={(text) => setQty({ text, error: null })}
              onBlur={() => undefined}
              onStep={(d) => {
                const r = parseQuantity(qty.text, "non_negative");
                if (r.ok) setQty({ text: formatQuantity(Math.max(0, Math.round((r.value + d) * 10) / 10)), error: null });
              }}
            />
          </GroupField>
        )}
        <RestockField defaultOpen idPrefix="edit-panel-restock" tracking={toLevel ? "level" : "count"} unit={unit?.name ?? ""} value={restock} onChange={setRestock} />
      </Group>
      <div className="mt-3 flex items-center gap-2">
        <Button type="button" className="h-11" onClick={apply}>
          変える
        </Button>
        <Button type="button" variant="ghost" size="text" onClick={onClose}>
          やめる
        </Button>
      </div>
    </div>
  );
}

/** 保存された値に追従する下書き。保存された値が変わったら(自分の保存・相手の変更)下書きを捨てて、その値にそろえる */
function useDraft(saved: string): [string, (v: string) => void] {
  const [d, setD] = useState({ saved, text: saved });
  if (d.saved !== saved) setD({ saved, text: saved });
  return [d.saved === saved ? d.text : saved, (text) => setD({ saved, text })];
}

type Lookup = ReturnType<typeof useLookup>;
const guardOf = (offline: boolean) => (fn: () => void) => () => (offline ? notify(MSG_OFFLINE) : fn());

function CountBlocks({ item, stocks, offline, lookup }: { item: Item; stocks: ItemStock[]; offline: boolean; lookup: Lookup }) {
  // 期限の近い順 → 期限なし。同じ期限は登録した順(一覧と同じ並び)
  const sorted = [...stocks].sort((a, b) => {
    if ((a.expiresOn === null) !== (b.expiresOn === null)) return a.expiresOn === null ? 1 : -1;
    if (a.expiresOn !== b.expiresOn && a.expiresOn !== null && b.expiresOn !== null) return a.expiresOn < b.expiresOn ? -1 : 1;
    return a.createdAt < b.createdAt ? -1 : a.createdAt > b.createdAt ? 1 : a.id < b.id ? -1 : 1;
  });
  return sorted.map((s) => <StockBlock key={s.id} stock={s} item={item} offline={offline} lookup={lookup} />);
}

function StockBlock({ stock, item, offline, lookup }: { stock: ItemStock; item: Item; offline: boolean; lookup: Lookup }) {
  const { store, snapshot } = useStock();
  const { today } = snapshot;
  const guard = guardOf(offline);
  const [draft, setDraft] = useState<{ text: string; error: string | null } | null>(null);
  const shown = draft ?? { text: formatQuantity(stock.quantity), error: null };
  const place = lookup.locationName(stock.locationId) || "場所なし";
  const unit = lookup.unitName(item);
  const countable = lookup.isCountable(item);

  const withUndo = (handle: ReturnType<typeof store.setQuantity>) => {
    if (handle) notify(handle.label, { label: "元に戻す", onClick: handle.undo });
  };
  const commit = () => {
    if (!draft || offline) return;
    const r = parseQuantity(draft.text, "non_negative");
    if (!r.ok) return setDraft({ text: draft.text, error: QUANTITY_ERROR[r.error] });
    setDraft(null);
    if (r.value !== stock.quantity) withUndo(store.setQuantity(stock.id, r.value));
  };
  const status = expiryStatus(stock.expiresOn, today);
  return (
    <div role="group" aria-label={`${item.name}(${place})`} data-stock-block="" className="py-1 pr-3.5">
      <div className="flex items-center justify-between gap-3">
        <QtyField
          id={`edit-stock-${stock.id}`}
          label={`${item.name}の数`}
          value={shown.text}
          unit={unit}
          steppers={countable}
          readOnly={offline}
          error={shown.error}
          onChange={(text) => setDraft({ text, error: null })}
          onBlur={commit}
          onStep={(delta) => guard(() => withUndo(store.setQuantity(stock.id, stepQuantity(stock.quantity, delta, "list"))))()}
        />
        <Button type="button" variant="ghost" size="text" className="-mr-2" aria-label={`${item.name}(${place})を使い切り`} aria-disabled={offline || undefined} onClick={guard(() => withUndo(store.useUp(stock.id)))}>
          使い切り
        </Button>
      </div>
      <div className="flex flex-wrap items-center gap-x-4">
        <LocationSelect
          align="start"
          aria-label={`${item.name}の場所`}
          value={stock.locationId}
          locations={lookup.locations}
          aria-disabled={offline || undefined}
          onPick={(id) => guard(() => store.patchStock(stock.id, { locationId: id }))()}
        />
        <DateField
          align="start"
          id={`edit-exp-${stock.id}`}
          aria-label="期限"
          value={stock.expiresOn ?? ""}
          today={today}
          readOnly={offline}
          clearLabel={`${item.name}(${place})の期限をクリア`}
          onChange={(v) => guard(() => store.patchStock(stock.id, { expiresOn: v || null }))()}
        />
        {status !== "none" && <span className={cn("type-note font-strong", status === "expired" ? "text-destructive" : "text-warn-foreground")}>{expiryWord(stock.expiresOn, today)}</span>}
      </div>
    </div>
  );
}

function LevelCard({ item, offline, lookup }: { item: Item; offline: boolean; lookup: Lookup }) {
  const { store } = useStock();
  const guard = guardOf(offline);
  return (
    <Group>
      <GroupField label="今の残量">
        <LevelSegments label="残量" value={item.stockLevel ?? "full"} onChange={(l) => guard(() => store.setLevel(item.id, l))()} />
      </GroupField>
      {item.itemKind === "food" && (
        <Field label="場所" htmlFor="edit-place">
          <LocationSelect id="edit-place" aria-label={`${item.name}の場所`} value={item.locationId} locations={lookup.locations} aria-disabled={offline || undefined} onPick={(id) => guard(() => store.setItemLocation(item.id, id))()} />
        </Field>
      )}
    </Group>
  );
}

// 数の日用品の在庫のブロック(品物に 1 つ。数と単位だけ。場所・期限・「使い切り」は無い。0 にすると「使い切りました」+「元に戻す」で、ブロックは「0」で残る。OD-stock-uiux-42 A)
function SupplyBlock({ item, data, offline, lookup }: { item: Item; data: StockData; offline: boolean; lookup: Lookup }) {
  const { store } = useStock();
  const guard = guardOf(offline);
  const total = totalQuantity(item.id, data);
  const [draft, setDraft] = useState<{ text: string; error: string | null } | null>(null);
  const shown = draft ?? { text: formatQuantity(total), error: null };
  const withUndo = (handle: ReturnType<typeof store.setSupplyQuantity>) => {
    if (handle) notify(handle.label, { label: "元に戻す", onClick: handle.undo });
  };
  const commit = () => {
    if (!draft || offline) return;
    const r = parseQuantity(draft.text, "non_negative");
    if (!r.ok) return setDraft({ text: draft.text, error: QUANTITY_ERROR[r.error] });
    setDraft(null);
    if (r.value !== total) withUndo(store.setSupplyQuantity(item.id, r.value));
  };
  return (
      <GroupField label="数">
        <QtyField
          id={`edit-stock-${item.id}`}
          label={`${item.name}の数`}
          value={shown.text}
          unit={lookup.unitName(item)}
          steppers={lookup.isCountable(item)}
          readOnly={offline}
          minusDisabled={total <= 0}
          error={shown.error}
          onChange={(text) => setDraft({ text, error: null })}
          onBlur={commit}
          onStep={(d) =>
            guard(() => {
              setDraft(null);
              if (d === -1 && total <= 0) return;
              withUndo(store.stepSupply(item.id, d));
            })()
          }
        />
      </GroupField>
  );
}
