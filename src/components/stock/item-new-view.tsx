"use client";

import { useSearchParams } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { itemEmoji } from "@/modules/stock/emoji";
import { formatQuantity, parseQuantity, stepQuantity } from "@/modules/stock/quantity";
import {
  defaultLocationForGenre, itemOnlyInput, prefillFromItem, validateRegistration, type RegistrationInput,
} from "@/modules/stock/registration";
import { fromRestockUi, toRestockUi } from "@/modules/stock/restock";
import { kindOfOrigin, parseOriginQuery, stockHref } from "@/modules/stock/routes";
import { normalizeFreeText, supplyGenres } from "@/modules/stock/supply";
import type { Item, ItemKind, StockLevel, Tracking } from "@/modules/stock/types";
import {
  DateField, Field, GroupField, LevelSegments, LocationSelect, MSG_OFFLINE, NativeSelect, OfflineCard, QUANTITY_ERROR, QtyField, SupplyGenreField, UnitSelect, loadStateBody, notify,
} from "./bits";
import { Group, GroupSection } from "./card";
import { Frame } from "./frame";
import { Pic } from "./icons";
import { useLookup } from "./lookup";
import { RestockField, defaultRestockForm, restockUiFromForm, toRestockForm, type RestockForm } from "./restock-field";
import { useStock, useStockContext } from "./stock-provider";

// 品物の登録(正典 docs/design/ui-refresh/)。

type Form = {
  /** 「登録するもの」が「品物だけ」(OD-stock-route-10) */
  itemOnly: boolean;
  kind: ItemKind;
  /** 日用品のジャンル(自由入力)と備考 */
  supplyGenre: string;
  note: string;
  name: string;
  picked: Item | null;
  tracking: Tracking;
  qty: string;
  unitId: string;
  level: StockLevel;
  genreId: string;
  locationId: string;
  purchased: string;
  expires: string;
  restock: RestockForm;
};
type Errors = { name?: string; restock?: string; genre?: string; unit?: string; qty?: string; tracking?: string };

const TRACKING_LABEL: Record<Tracking, string> = { count: "数で管理", level: "残量で管理" };
const KIND_LABEL: Record<ItemKind, string> = { food: "食材", supply: "日用品" };
/** 管理のしかたの初期値(食材 = 数、日用品 = 残量。OD-stock-uiux-15 A) */
const defaultTracking = (kind: ItemKind): Tracking => (kind === "food" ? "count" : "level");
const emptyForm = (today: string, kind: ItemKind = "food"): Form => ({
  itemOnly: false, kind, supplyGenre: "", note: "",
  name: "", picked: null, tracking: defaultTracking(kind), qty: "1", unitId: "", level: "full", genreId: "", locationId: "", purchased: today, expires: "",
  restock: defaultRestockForm(defaultTracking(kind)),
});

function formFromInput(input: RegistrationInput): Form {
  return {
    itemOnly: input.itemOnly === true,
    kind: input.kind,
    supplyGenre: input.supplyGenre ?? "",
    note: input.note ?? "",
    name: input.name,
    picked: null,
    tracking: input.tracking,
    qty: input.quantity === null ? "1" : formatQuantity(input.quantity),
    unitId: input.unitId ?? "",
    level: input.stockLevel,
    genreId: input.genreId ?? "",
    locationId: input.locationId ?? "",
    purchased: input.purchasedOn,
    expires: input.expiresOn ?? "",
    restock: toRestockForm(toRestockUi({ tracking: input.tracking, restockAtCount: input.restockAtCount, restockAtLevel: input.restockAtLevel })),
  };
}

export function ItemNewView() {
  const { from } = parseOriginQuery(useSearchParams());
  const { store, snapshot } = useStock();
  const { refill, consumeRefill, requestRefill } = useStockContext();
  const { load, connection, data, today } = snapshot;
  const offline = connection === "offline";
  const lookup = useLookup(data);

  const [form, setForm] = useState<Form>(() => emptyForm(today, kindOfOrigin(from)));
  // 候補の絞り込みに使う値。変換中(IME)は更新せず、確定してから更新する(OD-stock-food-10 A)
  const [query, setQuery] = useState("");
  const [errors, setErrors] = useState<Errors>({});
  const nameRef = useRef<HTMLInputElement>(null);
  const composing = useRef(false);

  const set = (patch: Partial<Form>) => setForm((f) => ({ ...f, ...patch }));

  // 登録の失敗の「入れ直す」: 失敗した入力の入った状態にして、品物名にフォーカス
  useEffect(() => {
    if (!refill) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- 外部の依頼(通知のボタン)を欄に写す。1回だけ
    setForm(formFromInput(refill.input));
    setQuery(refill.input.name.trim());
    setErrors({});
    consumeRefill();
    nameRef.current?.focus();
  }, [refill, consumeRefill]);

  const matches = useMemo(() => {
    const q = query.trim();
    if (q === "" || form.picked) return [];
    return data.items.filter((i) => i.name.includes(q)).slice(0, 4);
  }, [query, form.picked, data.items]);
  const showCandidates = query.trim() !== "" && !form.picked;

  const pick = (item: Item) => {
    const p = prefillFromItem(item, data, form.purchased);
    setForm({
      ...emptyForm(today, item.itemKind),
      itemOnly: form.itemOnly,
      supplyGenre: p.supplyGenre ?? "",
      note: p.note ?? "",
      name: item.name,
      picked: item,
      tracking: p.tracking,
      unitId: p.unitId ?? "",
      genreId: p.genreId ?? "",
      locationId: p.locationId ?? "",
      level: p.stockLevel,
      purchased: form.purchased,
      expires: p.expiresOn ?? "",
      restock: toRestockForm(toRestockUi({ tracking: p.tracking, restockAtCount: p.restockAtCount, restockAtLevel: p.restockAtLevel })),
    });
    setQuery(item.name);
    setErrors({});
    nameRef.current?.blur();
  };

  const toInput = (): RegistrationInput => {
    const q = parseQuantity(form.qty, "positive");
    const supply = form.kind === "supply";
    if (form.itemOnly) return itemOnlyInput({ kind: form.kind, name: form.name, genreId: form.genreId || null, supplyGenre: normalizeFreeText(form.supplyGenre), today });
    return {
      kind: form.kind,
      supplyGenre: supply ? normalizeFreeText(form.supplyGenre) : null,
      note: supply ? normalizeFreeText(form.note) : null,
      name: form.name.trim(),
      tracking: form.tracking,
      genreId: supply ? null : form.genreId || null,
      unitId: form.tracking === "count" ? form.unitId || null : null,
      quantity: form.tracking === "count" && q.ok ? q.value : null,
      stockLevel: form.level,
      locationId: supply ? null : form.locationId || null,
      purchasedOn: form.purchased,
      expiresOn: !supply && form.tracking === "count" ? form.expires || null : null,
      ...fromRestockUi(form.tracking, restockUiFromForm(form.restock) ?? { kind: "none" }),
    };
  };

  const validate = (): Errors => {
    const e: Errors = {};
    const input = toInput();
    if (input.name === "") e.name = "品物名を入れてください";
    else {
      const mismatch = validateRegistration(input, data);
      if (mismatch?.error === "kind_mismatch") {
        e.name = `「${mismatch.itemName}」は${KIND_LABEL[mismatch.currentKind]}にあります。候補から選んでください。`;
        return e;
      }
      if (mismatch?.error === "tracking_mismatch") {
        const label = TRACKING_LABEL[mismatch.currentTracking];
        e.tracking = `${mismatch.itemName}は「${label}」の品物です。「${label}」を選んでください。`;
        return e;
      }
      if (mismatch?.error === "unit_mismatch") {
        const unit = data.units.find((u) => u.id === mismatch.currentUnitId)?.name ?? "";
        e.unit = `${mismatch.itemName}の在庫は「${unit}」で数えています。「${unit}」を選ぶか、在庫を使い切ってから登録してください。`;
        return e;
      }
    }
    if (form.itemOnly) {
      if (form.kind === "food" && form.genreId === "") e.genre = "ジャンルを選んでください";
      return e;
    }
    if (form.tracking === "count" && form.restock.mode === "count" && restockUiFromForm(form.restock) === null) e.restock = form.restock.error ?? QUANTITY_ERROR.not_positive;
    if (form.kind === "food" && form.genreId === "") e.genre = "ジャンルを選んでください";
    if (form.tracking === "count") {
      const q = parseQuantity(form.qty, "positive");
      if (!q.ok) e.qty = QUANTITY_ERROR[q.error];
      if (form.unitId === "") e.unit = "単位を選んでください";
    }
    return e;
  };

  const focusFirstError = (e: Errors) => {
    const target = e.name
      ? "#item-new-name"
      : e.tracking
        ? "[data-tracking-group] button"
        : e.genre
          ? "#item-new-genre"
          : e.qty
            ? "#item-new-qty"
            : e.restock && !e.unit
              ? "#item-new-restock-n"
              : "#item-new-unit";
    document.querySelector<HTMLElement>(target)?.focus();
  };

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    if (offline) {
      notify(MSG_OFFLINE);
      return;
    }
    const next = validate();
    setErrors(next);
    if (next.restock) set({ restock: { ...form.restock, error: next.restock } });
    if (Object.keys(next).length > 0) {
      focusFirstError(next);
      return;
    }
    const input = toInput();
    notify(`${input.name}を登録しました`);
    setForm({ ...emptyForm(today, form.kind), itemOnly: form.itemOnly }); // 続けて登録できるように、選んだものは残す
    setQuery("");
    // 保存を待たずに欄を戻す。失敗したら入力を返して「入れ直す」(6秒)
    void store.register(input).then((r) => {
      if (r.ok) return;
      notify(`${input.name}を登録できませんでした`, {
        label: "入れ直す",
        onClick: () => requestRefill(input),
      });
    });
  };

  const supplyCandidates = useMemo(() => supplyGenres(data), [data]);
  const countable = form.unitId === "" || (data.units.find((u) => u.id === form.unitId)?.isCountable ?? true);
  const unitName = data.units.find((u) => u.id === form.unitId)?.name ?? "";
  const step = (delta: 1 | -1) => {
    const q = parseQuantity(form.qty, "positive");
    if (!q.ok) return set({ qty: "1" });
    set({ qty: formatQuantity(stepQuantity(q.value, delta, "form")) });
  };

  const frame = { backHref: stockHref(from), active: from, title: "品物の登録", surface: "grouped" } as const;
  const state = loadStateBody({ load, offline, noun: "在庫", onRetry: () => store.reload(), className: "mt-4" });
  if (state !== null) return <Frame {...frame}>{state}</Frame>;

  const genreName = form.kind === "supply" ? form.supplyGenre : lookup.genres.find((g) => g.id === form.genreId)?.name;
  const counting = form.tracking === "count";
  return (
    <Frame
      {...frame}
      bar={
        <Button type="submit" form="item-new-form" className="w-full">
          登録する
        </Button>
      }
    >
      {offline && <OfflineCard className="mt-3" />}
      <form id="item-new-form" onSubmit={submit} noValidate className="mt-4">
        <GroupSection note={form.itemOnly ? "在庫の数は増えません。買い物リストの候補とジャンルに使います。" : undefined}>
          <Group>
            <GroupField label="種類">
              <ToggleGroup
                aria-label="品物の種類"
                value={[form.kind]}
                onValueChange={(v) => {
                  if ((v[0] === "food" || v[0] === "supply") && v[0] !== form.kind) {
                    // 種別を変えると、管理のしかたは種別の既定に戻り、ジャンル・場所・期限が空に戻る(OD-stock-uiux-50 (5))
                    set({
                      kind: v[0], tracking: defaultTracking(v[0]), restock: defaultRestockForm(defaultTracking(v[0])), genreId: "", locationId: "", expires: "", supplyGenre: "", note: "", picked: null,
                    });
                    setErrors({});
                  }
                }}
              >
                <ToggleGroupItem value="food">食材</ToggleGroupItem>
                <ToggleGroupItem value="supply">日用品</ToggleGroupItem>
              </ToggleGroup>
            </GroupField>
            <GroupField label="登録するもの">
              <ToggleGroup
                aria-label="登録するもの"
                value={[form.itemOnly ? "item" : "stock"]}
                onValueChange={(v) => {
                  if (!v[0]) return;
                  set({ itemOnly: v[0] === "item" });
                  setErrors({});
                }}
              >
                <ToggleGroupItem value="stock">在庫も</ToggleGroupItem>
                <ToggleGroupItem value="item">品物だけ</ToggleGroupItem>
              </ToggleGroup>
            </GroupField>
          </Group>
        </GroupSection>

        <GroupSection note="絵は名前から自動で付きます。">
          <Group>
            <div>
              <div className="flex min-h-15 items-center gap-2.5 pr-3.5">
                <Pic size="lg">{itemEmoji(form.name, genreName, form.kind)}</Pic>
                <Label htmlFor="item-new-name" className="sr-only">
                  品物名
                </Label>
                <Input
                  bare
                  ref={nameRef}
                  id="item-new-name"
                  className="text-xl font-strong"
                  placeholder="品物名"
                  value={form.name}
                  autoComplete="off"
                  aria-invalid={errors.name ? true : undefined}
                  aria-describedby={errors.name ? "item-new-name-err" : undefined}
                  onKeyDown={(e) => {
                    // 変換の確定の return も、return での送信もしない(候補を選ぶ前に登録されるのを防ぐ)
                    if (e.key === "Enter") e.preventDefault();
                  }}
                  onCompositionStart={() => {
                    composing.current = true;
                  }}
                  onCompositionEnd={(e) => {
                    composing.current = false;
                    setQuery(e.currentTarget.value);
                  }}
                  onChange={(e) => {
                    set({ name: e.target.value, picked: null });
                    setErrors((x) => ({ ...x, name: undefined }));
                    if (!composing.current && !(e.nativeEvent as InputEvent).isComposing) setQuery(e.target.value);
                  }}
                />
              </div>
              {errors.name && (
                <p id="item-new-name-err" className="pr-3.5 pb-2.5 type-note text-destructive">
                  {errors.name}
                </p>
              )}
              <p className="sr-only" aria-live="polite">
                {showCandidates && matches.length > 0 ? `候補 ${matches.length}件` : ""}
              </p>
              {showCandidates && (
                <section aria-label="品物名の候補" className="mr-3.5 mb-3 rounded-field bg-grouped px-3">
                  {matches.length === 0 ? (
                    <p className="py-2.5 type-note text-muted-foreground">候補はありません。このまま新しい品物として登録できます。</p>
                  ) : (
                    <ul className="divide-y divide-border">
                      {matches.map((c) => (
                        <li key={c.id}>
                          <button
                            type="button"
                            className="press flex min-h-11 w-full items-center gap-2.5 text-left text-base text-foreground outline-none focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
                            onClick={() => pick(c)}
                          >
                            <Pic size="sm">{itemEmoji(c.name, lookup.genreName(c), c.itemKind)}</Pic>
                            <span className="min-w-0 flex-1 break-words">{c.name}</span>
                            {c.itemKind !== form.kind && <span className="text-xs text-muted-foreground">{KIND_LABEL[c.itemKind]}</span>}
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>
              )}
            </div>
            {form.kind === "food" ? (
              <Field label="ジャンル" htmlFor="item-new-genre" error={errors.genre} errorId="item-new-genre-err">
                <NativeSelect
                  id="item-new-genre"
                  value={form.genreId}
                  aria-invalid={errors.genre ? true : undefined}
                  aria-describedby={errors.genre ? "item-new-genre-err" : undefined}
                  onChange={(e) => {
                    const genreId = e.target.value;
                    set({
                      genreId,
                      // 候補を選んだあとは、場所を変えない。そうでなければジャンルの既定の場所
                      locationId: form.picked ? form.locationId : (genreId ? (defaultLocationForGenre(genreId, data) ?? "") : ""),
                    });
                    setErrors((x) => ({ ...x, genre: undefined }));
                  }}
                >
                  <option value="">選んでください</option>
                  {lookup.genres.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.name}
                    </option>
                  ))}
                </NativeSelect>
              </Field>
            ) : (
              <SupplyGenreField id="item-new-genre" value={form.supplyGenre} onChange={(supplyGenre) => set({ supplyGenre })} candidates={supplyCandidates} />
            )}
            {!form.itemOnly && (
              <GroupField label="管理のしかた" error={errors.tracking} errorId="item-new-tracking-err" data-tracking-group="">
                <ToggleGroup
                  aria-label="管理のしかた"
                  className="w-33"
                  value={[form.tracking]}
                  onValueChange={(v) => {
                    if ((v[0] === "count" || v[0] === "level") && v[0] !== form.tracking) {
                      set({ tracking: v[0], restock: defaultRestockForm(v[0]) });
                      setErrors((x) => ({ ...x, tracking: undefined, unit: undefined, restock: undefined }));
                    }
                  }}
                >
                  <ToggleGroupItem value="count">数</ToggleGroupItem>
                  <ToggleGroupItem value="level">残量</ToggleGroupItem>
                </ToggleGroup>
              </GroupField>
            )}
          </Group>
        </GroupSection>

        {!form.itemOnly && (
          <>
            <GroupSection title="在庫">
              <Group>
                {counting ? (
                  <GroupField label="個数" error={errors.unit} errorId="item-new-unit-err">
                    <QtyField
                      id="item-new-qty"
                      label="個数"
                      value={form.qty}
                      unit={
                        <UnitSelect
                          id="item-new-unit"
                          aria-label="単位"
                          value={form.unitId}
                          units={lookup.units}
                          aria-invalid={errors.unit ? true : undefined}
                          aria-describedby={errors.unit ? "item-new-unit-err" : undefined}
                          onPick={(unitId) => {
                            set({ unitId });
                            setErrors((x) => ({ ...x, unit: undefined }));
                          }}
                        />
                      }
                      steppers={countable}
                      error={errors.qty}
                      onChange={(qty) => {
                        set({ qty });
                        setErrors((x) => ({ ...x, qty: undefined }));
                      }}
                      onBlur={() => {
                        const r = parseQuantity(form.qty, "positive");
                        if (r.ok) set({ qty: formatQuantity(r.value) });
                      }}
                      onStep={step}
                    />
                  </GroupField>
                ) : (
                  <GroupField label="残量">
                    <LevelSegments label="残量" value={form.level} onChange={(level) => set({ level })} />
                  </GroupField>
                )}
                {form.kind === "food" && (
                  <Field label="場所" htmlFor="item-new-place">
                    <LocationSelect id="item-new-place" value={form.locationId || null} locations={lookup.locations} onPick={(locationId) => set({ locationId })} />
                  </Field>
                )}
                {form.kind === "food" && counting && (
                  <Field label="期限" htmlFor="item-new-expires">
                    <DateField id="item-new-expires" value={form.expires} today={today} clearLabel="期限をクリア" onChange={(expires) => set({ expires })} />
                  </Field>
                )}
                <Field label="購入日" htmlFor="item-new-purchased">
                  <DateField id="item-new-purchased" value={form.purchased} today={today} onChange={(purchased) => purchased && set({ purchased })} />
                </Field>
              </Group>
            </GroupSection>
            <GroupSection>
              <Group>
                <RestockField key={form.tracking} idPrefix="item-new-restock" tracking={form.tracking} unit={unitName} value={form.restock} onChange={(restock) => set({ restock })} />
                {form.kind === "supply" && (
                  <div className="py-2.5 pr-3.5">
                    <Label htmlFor="item-new-note" className="mb-1">
                      備考
                    </Label>
                    <Textarea id="item-new-note" className="min-h-14" value={form.note} onChange={(e) => set({ note: e.target.value })} />
                  </div>
                )}
              </Group>
            </GroupSection>
          </>
        )}
      </form>
    </Frame>
  );
}
