"use client";

import { useEffect, useId, useState } from "react";
import { Calendar } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { formatDay } from "@/modules/stock/dates";
import { LEVEL_SYMBOL, LEVEL_WORD, NEXT_LEVEL } from "@/modules/stock/levels";
import type { StockLevel } from "@/modules/stock/types";
import { normalizeForSearch } from "@/modules/stock/supply";
import { UNDO_WINDOW_MS } from "@/modules/stock/store";
import { cn } from "cn";
import { DownIcon, MinusIcon, NextIcon, Pic, StepPlusIcon } from "./icons";

// 倉庫の画面の部品(正典 docs/design/ui-refresh/)。
// ---- 通知(Sonner。6秒、同時に1つ) ----
const SECONDS = UNDO_WINDOW_MS / 1000;
export const MSG_OFFLINE = "電波のある所で操作してください";

export function notify(message: string, action?: { label: string; onClick: () => void }) {
  toast.dismiss();
  toast(message, { duration: SECONDS * 1000, action });
}

// ---- 状態の知らせ(電波が無い・つながらない・品物が無い) ----
export function StateCard({
  title,
  children,
  role,
  className,
  action,
}: {
  title?: string;
  children?: React.ReactNode;
  role?: "status";
  className?: string;
  action?: React.ReactNode;
}) {
  return (
    <section role={role} className={cn("rounded-field bg-muted px-3.5 py-3", className)}>
      {title && <h2 className="text-sm font-strong text-foreground">{title}</h2>}
      {children && <p className="type-note text-muted-foreground">{children}</p>}
      {action && <div className="mt-3">{action}</div>}
    </section>
  );
}

/** 何も無い画面。中央に絵と文、あれば最初にすること */
export function EmptyState({ pic, title, children, action }: { pic: string; title: string; children?: React.ReactNode; action?: React.ReactNode }) {
  return (
    <section className="flex flex-col items-center px-5 pt-20 pb-6 text-center">
      <Pic size="hero">{pic}</Pic>
      <h2 className="mt-4 text-lg font-strong">{title}</h2>
      {children && <p className="mt-1 text-sm text-muted-foreground">{children}</p>}
      {action && <div className="mt-4.5">{action}</div>}
    </section>
  );
}

/** 「もう一度」。pending の間は押せず、文字が「読み込んでいます…」に替わる(OD-stock-feedback-14 A)。幅は min-w-40 のまま変わらない */
export function RetryButton({ onClick, pending = false }: { onClick: () => void; pending?: boolean }) {
  return (
    <Button type="button" className="min-w-40" disabled={pending} aria-busy={pending || undefined} onClick={onClick}>
      {pending ? "読み込んでいます…" : "もう一度"}
    </Button>
  );
}

export function OfflineCard({ className, subject = "在庫" }: { className?: string; subject?: string }) {
  return (
    <StateCard role="status" title="電波がありません" className={className}>
      {subject}は見られますが、変えられません。電波のある所で操作してください。
    </StateCard>
  );
}

/** 数の入力の誤りの文(OD-stock-uiux-46 A) */
export const QUANTITY_ERROR: Record<"empty" | "not_a_number" | "too_precise" | "not_positive", string> = {
  empty: "個数を入れてください",
  not_a_number: "数を入れてください",
  too_precise: "小数は第一位までです",
  not_positive: "0 より大きい数を入れてください",
};

// ---- 設定の行(Group の中に並べる)。左に名前、右に値。誤りは行の下 ----
const ROW = "flex min-h-11.5 items-center justify-between gap-3 pr-3.5";
function RowError({ id, children }: { id?: string; children: React.ReactNode }) {
  return (
    <p id={id} className="pr-3.5 pb-2 type-note text-destructive">
      {children}
    </p>
  );
}

/** 入力欄が1つの行 */
export function Field({ label, htmlFor, error, errorId, children }: { label: string; htmlFor?: string; error?: string | null; errorId?: string; children: React.ReactNode }) {
  return (
    <div>
      <div className={ROW}>
        <Label htmlFor={htmlFor} className="shrink-0">
          {label}
        </Label>
        <div className="flex min-w-0 items-center justify-end gap-1">{children}</div>
      </div>
      {error && <RowError id={errorId}>{error}</RowError>}
    </div>
  );
}

/** ボタンの並び(切り替え・±)の行 */
export function GroupField({
  label, error, errorId, hint, children, ...rest
}: {
  label: string; error?: string | null; errorId?: string; hint?: React.ReactNode; children: React.ReactNode;
} & React.HTMLAttributes<HTMLDivElement>) {
  const id = useId();
  return (
    <div role="group" aria-labelledby={id} {...rest}>
      <div className={cn(ROW, "flex-wrap gap-y-0")}>
        <span id={id} className="shrink-0">
          {label}
        </span>
        <div className="ml-auto flex min-w-0 items-center gap-2">{children}</div>
      </div>
      {hint && <p className="pr-3.5 pb-2.5 text-xs text-muted-foreground">{hint}</p>}
      {error && <RowError id={errorId}>{error}</RowError>}
    </div>
  );
}

/** 押すと下に中身が開く行(補充の目安、管理のしかた)。右に今の値 */
export function DisclosureRow({ label, value, open, onToggle, disabled, children }: { label: string; value: string; open: boolean; onToggle: () => void; disabled?: boolean; children?: React.ReactNode }) {
  return (
    <div>
      <button
        type="button"
        aria-expanded={open}
        aria-disabled={disabled || undefined}
        onClick={onToggle}
        className={cn(ROW, "press w-full text-left text-base outline-none focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring")}
      >
        <span className="shrink-0">{label}</span>
        <span className="flex min-w-0 items-center gap-1 text-muted-foreground">
          <span className="truncate">{value}</span>
          <NextIcon className={cn("transition-transform duration-150 motion-reduce:transition-none", open && "rotate-90")} />
        </span>
      </button>
      {open && <div className="pr-3.5 pb-3">{children}</div>}
    </div>
  );
}

/** 選択欄。右寄せの文字と ⌄(start なら左寄せ) */
export function NativeSelect({ className, align = "end", children, ...props }: React.ComponentProps<"select"> & { align?: "start" | "end" }) {
  return (
    <span className="relative inline-flex min-w-0 items-center">
      <select
        className={cn(
          "h-11 max-w-full min-w-11 appearance-none truncate rounded-check bg-transparent pr-5 text-base outline-none focus-visible:outline-2 focus-visible:outline-ring aria-invalid:text-destructive",
          align === "end" ? "text-muted-foreground [text-align-last:right]" : "text-foreground",
          className,
        )}
        {...props}
      >
        {children}
      </select>
      <DownIcon className="pointer-events-none absolute right-0 text-muted-foreground" />
    </span>
  );
}

/** 場所の選択欄。場所なしから選ぶときだけ「場所なし」を出す(選んだあとに場所なしへは戻せない) */
export function LocationSelect({ value, locations, onPick, ...props }: { value: string | null; locations: { id: string; name: string }[]; onPick: (id: string) => void } & Omit<React.ComponentProps<typeof NativeSelect>, "value" | "onChange" | "children">) {
  return (
    <NativeSelect value={value ?? ""} onChange={(e) => e.target.value && onPick(e.target.value)} {...props}>
      {!value && <option value="">場所なし</option>}
      {locations.map((l) => (
        <option key={l.id} value={l.id}>
          {l.name}
        </option>
      ))}
    </NativeSelect>
  );
}

/** 日付。見えるのは「12/28(月)」の文字で、その上に透明な日付の欄を重ねて、端末の日付の選び方を使う */
export function DateField({
  id, value, today, onChange, readOnly = false, clearLabel, align = "end", "aria-label": ariaLabel,
}: {
  id: string; value: string; today: string; onChange: (v: string) => void; readOnly?: boolean;
  /** 渡すと、日付があるときに「消す」を出す */
  clearLabel?: string;
  align?: "start" | "end";
  "aria-label"?: string;
}) {
  return (
    <span className="flex items-center">
      <span className={cn("relative flex h-11 min-w-20 items-center gap-1.5 rounded-check focus-within:outline-2 focus-within:outline-ring", align === "end" ? "justify-end text-muted-foreground" : "text-foreground")}>
        <Calendar aria-hidden="true" strokeWidth={1.8} className="size-4 shrink-0 text-muted-foreground" />
        <span aria-hidden="true" className="whitespace-nowrap">{value ? formatDay(value, today) : "選ぶ"}</span>
        <input
          id={id}
          type="date"
          aria-label={ariaLabel}
          value={value}
          readOnly={readOnly}
          className="absolute inset-0 size-full appearance-none text-base opacity-0"
          onClick={(e) => {
            // パソコンでは、アイコンの所を押さないと開かない
            try {
              if (!readOnly) e.currentTarget.showPicker?.();
            } catch {
              // 開けない端末では、欄に打つ
            }
          }}
          onChange={(e) => onChange(e.target.value)}
        />
      </span>
      {clearLabel && value && (
        <Button type="button" variant="ghost" size="text" className="-mr-2" aria-label={clearLabel} aria-disabled={readOnly || undefined} onClick={() => onChange("")}>
          消す
        </Button>
      )}
    </span>
  );
}

// ---- 数と残量 ----
const GROOVE = "relative flex h-11 min-w-30 items-center justify-between before:absolute before:inset-x-0 before:inset-y-1.75 before:rounded-control before:bg-muted";
const STEP = "press relative flex size-11 shrink-0 items-center justify-center text-accent-strong outline-none focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring";

/** ± と数(一覧の行・買い物の行)。見た目 120×30px、± の押せる範囲は 44px */
export function Stepper({
  text, minusLabel, plusLabel, onStep, minusDisabled = false, plusDisabled = false, live = false,
}: {
  text: React.ReactNode; minusLabel: string; plusLabel: string; onStep: (delta: 1 | -1) => void; minusDisabled?: boolean; plusDisabled?: boolean; live?: boolean;
}) {
  return (
    <div className={cn(GROOVE, "shrink-0")}>
      <button type="button" aria-label={minusLabel} aria-disabled={minusDisabled || undefined} className={STEP} onClick={() => onStep(-1)}>
        <MinusIcon />
      </button>
      <span data-quantity="" aria-live={live ? "polite" : undefined} className="relative text-center text-sm font-medium whitespace-nowrap">
        {text}
      </span>
      <button type="button" aria-label={plusLabel} aria-disabled={plusDisabled || undefined} className={STEP} onClick={() => onStep(1)}>
        <StepPlusIcon />
      </button>
    </div>
  );
}

const LEVEL_INK: Record<StockLevel, string> = { full: "text-foreground", low: "text-warn-foreground", out: "text-destructive" };

/** 残量のボタン。押すたびに ○ ある → △ 少ない → × ない */
export function LevelButton({ name, level, disabled, onCycle }: { name: string; level: StockLevel; disabled?: boolean; onCycle: () => void }) {
  return (
    <button
      type="button"
      aria-label={`${name}の残量 ${LEVEL_SYMBOL[level]} ${LEVEL_WORD[level]}。押すと ${LEVEL_SYMBOL[NEXT_LEVEL[level]]} にする`}
      aria-disabled={disabled || undefined}
      className={cn(GROOVE, "press w-30 shrink-0 justify-center gap-1.5 text-sm font-medium outline-none focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring", LEVEL_INK[level])}
      onClick={onCycle}
    >
      <span className="relative">{LEVEL_SYMBOL[level]}</span>
      <span className="relative">{LEVEL_WORD[level]}</span>
    </button>
  );
}

/** 残量を選ぶ切り替え(登録・編集) */
export function LevelSegments({ label, value, onChange }: { label: string; value: StockLevel; onChange: (l: StockLevel) => void }) {
  return (
    <ToggleGroup aria-label={label} value={[value]} onValueChange={(v) => v[0] && onChange(v[0] as StockLevel)}>
      {(["full", "low", "out"] as const).map((l) => (
        <ToggleGroupItem key={l} value={l} aria-label={`残量 ${LEVEL_SYMBOL[l]}`}>
          {LEVEL_SYMBOL[l]} {LEVEL_WORD[l]}
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  );
}

/** 選択欄の単位(数の右に置く) */
export function UnitSelect({ value, units, onPick, ...props }: { value: string; units: { id: string; name: string }[]; onPick: (id: string) => void } & Omit<React.ComponentProps<typeof NativeSelect>, "value" | "onChange" | "children">) {
  return (
    <NativeSelect value={value} onChange={(e) => e.target.value && onPick(e.target.value)} {...props}>
      {value === "" && <option value="">単位を選ぶ</option>}
      {units.map((u) => (
        <option key={u.id} value={u.id}>
          {u.name}
        </option>
      ))}
    </NativeSelect>
  );
}

// 数の入力([− 入力欄 +] 単位)。オフラインのときは入力欄が readOnly、± は aria-disabled(見た目は変えない)
export function QtyField({
  id, label, value, unit, steppers, readOnly = false, minusDisabled = false, error, onChange, onBlur, onStep,
}: {
  id: string;
  label: string;
  value: string;
  /** 右に置く単位(文字か、選択欄) */
  unit: React.ReactNode;
  steppers: boolean;
  readOnly?: boolean;
  /** 0 の − を押せなくする(数の日用品。aria-disabled、見た目は変えない) */
  minusDisabled?: boolean;
  error?: string | null;
  onChange: (v: string) => void;
  onBlur: () => void;
  onStep: (delta: 1 | -1) => void;
}) {
  const errId = `${id}-err`;
  return (
    <div>
      <div className="flex items-center justify-end gap-2">
        <div className={cn(GROOVE, !steppers && "min-w-20 px-2")}>
          {steppers && (
            <button type="button" aria-label={`${label}を1減らす`} aria-disabled={readOnly || minusDisabled || undefined} className={STEP} onClick={() => onStep(-1)}>
              <MinusIcon />
            </button>
          )}
          <Input
            bare
            id={id}
            type="text"
            inputMode="decimal"
            autoComplete="off"
            aria-label={label}
            className={cn("relative text-center font-strong", steppers ? "w-9" : "w-16")}
            value={value}
            readOnly={readOnly}
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? errId : undefined}
            onChange={(e) => onChange(e.target.value)}
            onBlur={onBlur}
          />
          {steppers && (
            <button type="button" aria-label={`${label}を1増やす`} aria-disabled={readOnly || undefined} className={STEP} onClick={() => onStep(1)}>
              <StepPlusIcon />
            </button>
          )}
        </div>
        {unit && <span className="shrink-0">{unit}</span>}
      </div>
      {error && (
        <p id={errId} className="pb-2 text-right type-note text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}

/**
 * 1秒を超えて待つときの、場所を取った形(OD-stock-layout-04 A)。1秒までは stock-provider.tsx が前の表示のまま待たせる。
 * 棒の幅は飾り(実際の件数とは合わない)。
 */
export function LoadingSkeleton() {
  return (
    <div role="status" data-skeleton="" className="mt-4">
      <p className="text-sm text-muted-foreground">読み込んでいます…</p>
      <div aria-hidden="true" className="mt-5 grid gap-7">
        {["w-1/3", "w-3/4", "w-3/5", "w-2/3", "w-1/2"].map((width) => (
          <span key={width} className={cn("block h-4 rounded-check bg-border", width)} />
        ))}
      </div>
    </div>
  );
}

/** 「もう一度」を押してから、押せない状態を保つ最短の時間(OD-stock-feedback-14 A)。失敗が速く返っても、押せたと分かるように */
export const RETRY_MIN_MS = 500;

/** active になってから ms たったら true。ms が 0 以下なら active のまま */
function useElapsed(active: boolean, ms: number): boolean {
  const [elapsed, setElapsed] = useState(false);
  useEffect(() => {
    if (!active || ms <= 0) return;
    const t = setTimeout(() => setElapsed(true), ms);
    return () => {
      clearTimeout(t);
      setElapsed(false);
    };
  }, [active, ms]);
  return active && (ms <= 0 || elapsed);
}

type LoadStateProps = {
  load: "loading" | "ready" | "error";
  offline: boolean;
  noun: string;
  onRetry: () => void;
  className?: string;
  /** 最初の読み込みで、この時間までは何も出さない(やること・レシピの「1秒までは出さない」)。既定 0 = すぐ読み込み中の表示 */
  quietMs?: number;
};

/**
 * 読み込み中と読み込みの失敗の本文。読み込み中と失敗で同じ部品のまま入れ替わるので、「もう一度」を押したあとの状態が残る。
 * 押したら、結果が出るまで(最短 RETRY_MIN_MS)失敗のカードを残したまま、ボタンを押せない「読み込んでいます…」にする(OD-stock-feedback-14 A)。
 */
function LoadState({ load, offline, noun, onRetry, className, quietMs = 0 }: LoadStateProps) {
  const [retrying, setRetrying] = useState(false);
  const [held, setHeld] = useState(false);
  useEffect(() => {
    if (!held) return;
    const t = setTimeout(() => setHeld(false), RETRY_MIN_MS);
    return () => clearTimeout(t);
  }, [held]);
  // 結果が出て、最短の時間もたったら、押せる状態に戻す
  if (retrying && !held && load !== "loading") setRetrying(false);
  const shown = useElapsed(load === "loading" && !retrying, quietMs);

  if (load === "loading" && !retrying) return shown ? <LoadingSkeleton /> : null;
  const retry = (
    <RetryButton
      pending={retrying}
      onClick={() => {
        setRetrying(true);
        setHeld(true);
        onRetry();
      }}
    />
  );
  return offline ? (
    <StateCard title="電波がありません" className={className} action={retry}>
      {noun}を読み込むには電波が要ります。電波のある所で、もう一度お試しください。
    </StateCard>
  ) : (
    <StateCard title="つながりませんでした" className={className} action={retry}>
      通信できなかったため、{noun}を読み込めませんでした。電波のよい場所で、もう一度お試しください。
    </StateCard>
  );
}

/** 読み込み中・読み込みの失敗の本文(null なら読み込めている)。名詞だけ画面ごとに替える(docs/design/stock-master/ OD-stock-master-02 (1)) */
export function loadStateBody(props: LoadStateProps): React.ReactNode {
  if (props.load === "ready") return null;
  return <LoadState key="load-state" {...props} />;
}

/**
 * 日用品のジャンル(OD-stock-uiux-35 B・45 A): 自由入力 + いま使っている語の候補。空でもかまわない。設定の行として置く。
 * 候補は欄を触っている間だけ出す。onCommit は欄を離れたとき・候補を押したときに呼ぶ(品物の編集は、ここで保存する)。
 */
export function SupplyGenreField({
  id, value, onChange, onCommit, candidates, readOnly = false,
}: {
  id: string;
  value: string;
  onChange: (v: string) => void;
  onCommit?: (v: string) => void;
  candidates: string[];
  readOnly?: boolean;
}) {
  const [active, setActive] = useState(false);
  const q = normalizeForSearch(value.trim());
  const shown = candidates.filter((c) => q === "" || candidates.includes(value.trim()) || normalizeForSearch(c).includes(q));
  return (
    <div
      onFocus={() => setActive(true)}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setActive(false);
      }}
    >
      <div className={ROW}>
        <Label htmlFor={id} className="shrink-0">
          ジャンル
        </Label>
        <Input
          bare
          id={id}
          value={value}
          placeholder="なし"
          autoComplete="off"
          readOnly={readOnly}
          className="text-right text-muted-foreground"
          onChange={(e) => onChange(e.target.value)}
          onBlur={() => onCommit?.(value.trim())}
        />
      </div>
      <p className="sr-only" aria-live="polite">
        {active && shown.length > 0 ? `候補 ${shown.length}件` : ""}
      </p>
      {active && shown.length > 0 && (
        <ToggleGroup
          look="text"
          aria-label="ジャンルの候補"
          className="flex-wrap pr-3.5 pb-1"
          // 押しても入力欄のフォーカスを外さない(外れると候補が閉じて、押した所が消える)
          onPointerDown={(e) => e.preventDefault()}
          onMouseDown={(e) => e.preventDefault()}
          value={candidates.includes(value.trim()) ? [value.trim()] : []}
          onValueChange={(v) => {
            if (readOnly) return;
            onChange(v[0] ?? "");
            onCommit?.(v[0] ?? "");
          }}
        >
          {shown.map((c) => (
            <ToggleGroupItem key={c} value={c}>
              {c}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      )}
    </div>
  );
}
