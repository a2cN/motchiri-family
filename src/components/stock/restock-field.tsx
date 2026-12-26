"use client";

import { Input } from "@/components/ui/input";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { parseQuantity } from "@/modules/stock/quantity";
import { formatQuantity } from "@/modules/stock/quantity";
import { restockDefaults, type RestockUi } from "@/modules/stock/restock";
import type { Tracking } from "@/modules/stock/types";
import { useState } from "react";
import { DisclosureRow, QUANTITY_ERROR } from "./bits";

// 部品「補充の目安」(正典 docs/design/ui-refresh/)。設定の行で、押すと選ぶ所が開く。
// 数で管理: 切れたら / 数で決める(数の欄 + 「<単位> 以下で」)/ なし。残量で管理: △で / ×で / なし。

/** 欄の値。数の欄は文字のまま持つ */
export type RestockForm = { mode: RestockUi["kind"]; n: string; error: string | null };

export const toRestockForm = (ui: RestockUi): RestockForm => ({ mode: ui.kind, n: ui.kind === "count" ? formatQuantity(ui.n) : "1", error: null });
export const defaultRestockForm = (tracking: Tracking): RestockForm => toRestockForm(restockDefaults(tracking));

/** 欄の値を RestockUi に直す。数で決めるの数が読めなければ null(誤り) */
export function restockUiFromForm(form: RestockForm): RestockUi | null {
  if (form.mode !== "count") return { kind: form.mode } as RestockUi;
  const q = parseQuantity(form.n, "positive");
  return q.ok ? { kind: "count", n: q.value } : null;
}

const COUNT_MODES: { value: RestockUi["kind"]; label: string }[] = [
  { value: "zero", label: "切れたら" },
  { value: "count", label: "数で決める" },
  { value: "none", label: "なし" },
];
const LEVEL_MODES: { value: RestockUi["kind"]; label: string }[] = [
  { value: "low", label: "△で" },
  { value: "out", label: "×で" },
  { value: "none", label: "なし" },
];

function settle(text: string): { text: string; error: string | null } {
  const r = parseQuantity(text, "positive");
  if (!r.ok) return { text, error: QUANTITY_ERROR[r.error] };
  return { text: formatQuantity(r.value), error: null };
}

/** 行の右に出す今の値 */
export function restockSummary(form: RestockForm, unit: string): string {
  switch (form.mode) {
    case "none": return "なし";
    case "zero": return "切れたら";
    case "count": return `残り${form.n}${unit}になったら`;
    case "low": return "△ 少なくなったら";
    case "out": return "× なくなったら";
  }
}

export function RestockField({
  idPrefix, tracking, unit, value, onChange, onCommit, readOnly = false, defaultOpen = false,
}: {
  idPrefix: string;
  tracking: Tracking;
  unit: string;
  value: RestockForm;
  onChange: (next: RestockForm) => void;
  /** 選び直したとき・数の欄を離れたとき(品物の編集は、ここで保存する) */
  onCommit?: (next: RestockForm) => void;
  readOnly?: boolean;
  /** 管理のしかたを変えるパネルの中では、はじめから開いておく */
  defaultOpen?: boolean;
}) {
  const [opened, setOpened] = useState(defaultOpen);
  const modes = tracking === "count" ? COUNT_MODES : LEVEL_MODES;
  const errId = `${idPrefix}-n-err`;
  const open = opened || value.error !== null; // 誤りがあれば、必ず見える所に出す
  return (
    <div data-restock="">
      <DisclosureRow label="補充の目安" value={restockSummary(value, unit)} open={open} onToggle={() => setOpened(!open)}>
        <ToggleGroup
          aria-label="補充の目安"
          value={[value.mode]}
          onValueChange={(v) => {
            if (!v[0]) return;
            const next = { ...value, mode: v[0] as RestockUi["kind"], error: null };
            onChange(next);
            onCommit?.(next);
          }}
        >
          {modes.map((m) => (
            <ToggleGroupItem key={m.value} value={m.value}>
              {m.label}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
        {tracking === "count" && value.mode === "count" && (
          <div className="mt-1 flex items-center justify-end gap-2">
            <Input
              id={`${idPrefix}-n`}
              type="text"
              inputMode="decimal"
              autoComplete="off"
              aria-label="補充の目安の数"
              className="w-20 text-center"
              value={value.n}
              readOnly={readOnly}
              aria-invalid={value.error ? true : undefined}
              aria-describedby={value.error ? errId : undefined}
              onChange={(e) => onChange({ ...value, n: e.target.value, error: null })}
              onBlur={() => {
                const s = settle(value.n);
                const next = { ...value, n: s.text, error: s.error };
                onChange(next);
                onCommit?.(next);
              }}
            />
            <span>{unit ? `${unit} 以下で` : "以下で"}</span>
          </div>
        )}
        {value.error && (
          <p id={errId} className="mt-1 text-right type-note text-destructive">
            {value.error}
          </p>
        )}
        <p className="mt-1 text-xs text-muted-foreground">ここまで減ったら、買い物リストに載ります。</p>
      </DisclosureRow>
    </div>
  );
}
