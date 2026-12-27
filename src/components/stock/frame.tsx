"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Toaster } from "@/components/ui/sonner";
import { itemsHref, mastersHref, type StockOrigin } from "@/modules/stock/routes";
import { ActionMenu } from "./action-menu";
import { BackIcon, PlusIcon } from "./icons";
import { STOCK_NAV, type ModuleNav } from "./sections";
import { cn } from "cn";

// 画面の枠(正典 docs/design/ui-refresh/)。
// 下のタブ(スマホ・iPad 縦。上の階層の画面だけ)、左のサイドバー(iPad 横。サブ画面にも)、上の「‹」、右上の ＋ と ⋯。
// 幅の区切り: 768px 未満 = スマホ、768〜1023px = iPad 縦(md)、1024px 以上 = iPad 横(lg)。本文は最大 680px(wide は買い物リスト)。
// タブとサイドバーの項目は STOCK_SECTIONS(sections.ts)の設定 1 つから描く(30 S-09)。

export function StockToaster() {
  return (
    <Toaster
      offset={{ bottom: "var(--toast-bottom, calc(24px + var(--safe-bottom)))" }}
      mobileOffset={{ bottom: "var(--toast-bottom, calc(24px + var(--safe-bottom)))", left: 16, right: 16 }}
      style={{ "--width": "480px" } as React.CSSProperties}
    />
  );
}

/** 文字を打つ欄(日付と select は除く)にフォーカスがある間だけ true(下の帯を隠す。Component Specs 5) */
function useTyping(): boolean {
  const [typing, setTyping] = useState(false);
  useEffect(() => {
    const isTextEntry = (el: Element | null) =>
      !!el && el.matches('input:not([type="date"]):not([type="checkbox"]):not([type="radio"]):not([type="button"]), textarea, [inputmode]');
    // 欄の外を押すと、押した瞬間にフォーカスが外れる。そこでタブを戻すと、押した行にかぶさって空振りするので、指を離す(click のあと)まで待つ
    let pressing = false;
    const update = () => {
      const next = isTextEntry(document.activeElement);
      if (next || !pressing) setTyping(next);
    };
    const later = () => setTimeout(update, 0);
    update();
    const press = () => (pressing = true);
    const release = () => {
      pressing = false;
      later();
    };
    const events = [["focusin", update], ["focusout", later], ["pointerdown", press], ["pointerup", release], ["pointercancel", release]] as const;
    for (const [type, fn] of events) document.addEventListener(type, fn, true);
    return () => {
      for (const [type, fn] of events) document.removeEventListener(type, fn, true);
    };
  }, []);
  // iOS はキーボードを出すと、見える範囲(visualViewport)だけを動かすことがある。上に残る帯が外へ出ないよう、打つ間だけずれを CSS 変数に入れる。
  // 閉じたあとに offsetTop が 0 に戻らない iOS の不具合があるので、フォーカスが外れたら必ず消す
  useEffect(() => {
    const vv = window.visualViewport;
    if (!typing || !vv) return;
    const root = document.documentElement;
    const update = () => root.style.setProperty("--keyboard-pan", `${Math.max(0, vv.offsetTop)}px`);
    update();
    vv.addEventListener("resize", update);
    vv.addEventListener("scroll", update);
    return () => {
      vv.removeEventListener("resize", update);
      vv.removeEventListener("scroll", update);
      root.style.removeProperty("--keyboard-pan");
    };
  }, [typing]);
  return typing;
}

export type Active = string | null;

function Tabs({ active, nav }: { active: Active; nav: ModuleNav }) {
  return (
    <nav aria-label={nav.label} className="border-t border-border bg-background pb-tabs lg:hidden">
      <ul className="mx-auto flex max-w-[35rem] px-4">
        {nav.sections.filter((x) => x.tab).map(({ key, href, label, icon: Icon }) => {
          const current = active === key;
          return (
            <li key={key} className="flex-1">
              <Link
                href={href}
                aria-current={current ? "page" : undefined}
                className={cn("press flex h-13 flex-col items-center justify-center gap-0.5 type-tab no-underline", current ? "font-strong text-accent-strong" : "text-muted-foreground")}
              >
                <Icon className="size-5.5" />
                <span>{label}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

function Sidebar({ active, nav }: { active: Active; nav: ModuleNav }) {
  return (
    <div data-stock-sidebar="" className="fixed inset-y-0 left-0 hidden w-58 flex-col border-r border-border bg-grouped px-3.5 pt-safe-top lg:flex">
      <Link href="/" className="press mt-6 inline-flex h-11 w-fit items-center gap-0.5 pr-2.5 text-base text-accent-strong no-underline">
        <BackIcon />
        トップ
      </Link>
      <div className="mx-3 mt-2 mb-2.5 text-xl font-heading">{nav.title}</div>
      <nav aria-label={nav.label}>
        <ul className="flex flex-col gap-0.5">
          {nav.sections.filter((x) => x.sidebar).map(({ key, href, label, icon: Icon }) => {
            const current = active === key;
            return (
              <li key={key}>
                <Link
                  href={href}
                  aria-current={current ? "page" : undefined}
                  className={cn("press flex h-11 items-center gap-3 rounded-control px-3 text-base no-underline", current ? "bg-primary font-strong text-primary-foreground" : "text-foreground")}
                >
                  <Icon className="size-5" />
                  {label}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
    </div>
  );
}

// 下に固定する帯とタブの入れ物。高さを測って --bottom-stack-h と --toast-bottom に入れる(「元に戻す」が帯・タブの 8px 上に出る)
function BottomStack({ children }: { children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const root = document.documentElement;
    const update = () => {
      const h = el.offsetHeight;
      root.style.setProperty("--bottom-stack-h", `${h}px`);
      root.style.setProperty("--toast-bottom", h > 0 ? `${h + 8}px` : "calc(24px + var(--safe-bottom))");
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => {
      observer.disconnect();
      root.style.removeProperty("--bottom-stack-h");
      root.style.removeProperty("--toast-bottom");
    };
  }, []);
  return (
    <div ref={ref} data-bottom-stack="" className="fixed inset-x-0 bottom-0 flex flex-col lg:left-58">
      {children}
    </div>
  );
}

/** 右上の ＋(品物の登録など)。画面ごとに1つ */
export function AddLink({ href, label }: { href: string; label: string }) {
  return (
    <Link href={href} aria-label={label} className="press flex size-11 items-center justify-center rounded-control no-underline">
      <span className="flex size-8 items-center justify-center rounded-full bg-primary text-primary-foreground">
        <PlusIcon />
      </span>
    </Link>
  );
}

/** 食材・日用品の ⋯。「品物の一覧」と「マスタ」(iPad 横はサイドバーにもある) */
export function StockMenu({ from }: { from: StockOrigin }) {
  const router = useRouter();
  return (
    <ActionMenu
      label="その他"
      actions={[
        { label: "品物の一覧", onSelect: () => router.push(itemsHref({ from, kind: from === "supply" ? "supply" : "food" })) },
        { label: "マスタ", onSelect: () => router.push(mastersHref({ from })) },
      ]}
    />
  );
}

/** 「‹」の行き先の名前 */
function backLabel(href: string): string {
  const path = href.split("?")[0];
  return { "/": "トップ", "/stock/": "食材", "/stock/supply/": "日用品", "/stock/shopping-list/": "買い物", "/stock/items/": "品物", "/chores/": "やること", "/chores/notes/": "覚書", "/chores/archive/": "アーカイブ", "/recipes/": "レシピ", "/recipes/plan/": "献立", "/recipes/detail/": "レシピ", "/recipes/import/": "取り込む" }[path] ?? "もどる";
}

export function Frame({
  backHref = "/",
  cancel = false,
  level = "sub",
  active = null,
  nav = STOCK_NAV,
  title,
  titleHidden = false,
  titleNote,
  lead,
  headerNote,
  actions,
  bar,
  surface = "plain",
  wide = false,
  children,
}: {
  /** 「‹」の行き先 */
  backHref?: string;
  /** 「‹ 行き先」の代わりに「キャンセル」を出す(保存せずに戻る追加の画面) */
  cancel?: boolean;
  /** top = 上の階層の画面(下のタブを出す。スマホと iPad 縦)、sub = サブ画面(タブなし。サイドバーは iPad 横のどちらにも出る) */
  level?: "top" | "sub";
  /** サイドバー・タブで選ばれた見た目にする項目 */
  active?: Active;
  /** どのモジュールの項目を出すか(既定は倉庫) */
  nav?: ModuleNav;
  title: string;
  /** 題名を目に見せない(品物の編集は、品物名の欄が題名の代わり) */
  titleHidden?: boolean;
  /** 題名の右の小さい文字(あとN件) */
  titleNote?: string;
  /** 題名の下の説明 */
  lead?: React.ReactNode;
  /** 「‹」の段の右の小さい文字(自動で保存、N件) */
  headerNote?: React.ReactNode;
  /** 右上のボタン(＋、⋯) */
  actions?: React.ReactNode;
  /** 下に固定する主なボタン */
  bar?: React.ReactNode;
  /** plain = 白地の一覧、grouped = 灰色の地に白いまとまり(入力・設定) */
  surface?: "plain" | "grouped";
  /** 買い物リスト: iPad で右にメモを並べる幅 */
  wide?: boolean;
  children: React.ReactNode;
}) {
  const typing = useTyping();
  const top = level === "top";
  const showStack = (bar || top) && !typing;
  const width = wide ? "max-w-5xl px-5 md:px-9" : surface === "grouped" ? "max-w-[712px] px-4" : "max-w-[720px] px-5";
  const grouped = surface === "grouped";
  return (
    <div data-surface={surface} className={cn("flex min-h-dvh flex-1 flex-col lg:pl-58", grouped ? "bg-grouped" : "bg-background")}>
      <Sidebar active={active} nav={nav} />
      <div className={cn("relative mx-auto flex w-full flex-1 flex-col pt-safe-top", width)}>
        <header className={cn("flex h-11 items-center justify-between md:mt-7", top && "lg:hidden")}>
          <Link
            href={backHref}
            aria-label={top ? "トップ" : cancel ? "キャンセル" : `${backLabel(backHref)}にもどる`}
            className={cn("press -ml-2 inline-flex h-11 min-w-11 items-center gap-0.5 pr-2.5 text-base text-accent-strong no-underline", top && "justify-center pr-0", cancel && "pl-2")}
          >
            {!cancel && <BackIcon />}
            {!top && (cancel ? "キャンセル" : backLabel(backHref))}
          </Link>
          {headerNote && <span className="pr-1 type-note text-muted-foreground">{headerNote}</span>}
        </header>
        <main className={cn("w-full flex-1", top && "lg:pt-7")} style={{ paddingBottom: "calc(var(--bottom-stack-h, 0px) + 28px + var(--safe-bottom))" }}>
          <div className={cn(titleHidden ? "sr-only" : "flex items-baseline gap-2 md:min-h-12 md:items-center", grouped && !titleHidden && "px-1")}>
            <h1 className="type-title">{title}</h1>
            {titleNote && <span className="type-section text-muted-foreground md:pt-2">{titleNote}</span>}
          </div>
          {lead && <p className={cn("mt-0.5 text-sm break-words text-muted-foreground", grouped && "px-1")}>{lead}</p>}
          {children}
        </main>
        {actions && <div className={cn("page-actions flex", wide && "md:right-6")}>{actions}</div>}
      </div>
      {showStack && (
        <BottomStack>
          {bar && (
            <div className="border-t border-border bg-background pt-2.5" style={{ paddingBottom: top ? "0.625rem" : "max(0.875rem, var(--safe-bottom))" }}>
              <div className="mx-auto w-full max-w-[712px] px-5">{bar}</div>
            </div>
          )}
          {top && <Tabs active={active} nav={nav} />}
        </BottomStack>
      )}
    </div>
  );
}
