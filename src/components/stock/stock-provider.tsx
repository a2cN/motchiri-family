"use client";

import { usePathname, useRouter } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { useAuth } from "@/components/auth/auth-context";
import { CheckingView } from "@/components/auth/checking-view";
import { StockStore, type FailureNotice, type StockSnapshot } from "@/modules/stock/store";
import type { RegistrationInput } from "@/modules/stock/registration";
import { itemNewHref } from "@/modules/stock/routes";
import { StockToaster } from "./frame";
import { ShoppingProvider, useShoppingLoad } from "./shopping-provider";
import { notify } from "./bits";

// 倉庫の store の Provider(30_architecture.md D-19)。倉庫の画面の間を移っても同じ store。
// ルートの layout(入口の門の内側)に置く: トップで押したときに読み込みを始め、揃ってから移るため(OD-stock-layout-04 A)。倉庫の外では store を持たない。
// 失敗の知らせ(保存できなかった・もう使い切られていた)は、ここで通知にする。

type Refill = { input: RegistrationInput; nonce: number };

type StockContextValue = {
  /** 倉庫の外(トップなど)では null */
  store: StockStore | null;
  /** 倉庫の画面を開く。揃うか 1 秒たつまで、今の画面のまま待つ */
  enter: (href: string) => void;
  /** 登録の失敗の「入れ直す」: 失敗した入力を持って品物の登録を開く */
  refill: Refill | null;
  requestRefill: (input: RegistrationInput) => void;
  consumeRefill: () => void;
};

const StockContext = createContext<StockContextValue | null>(null);

/** 失敗の知らせの文(docs/design/stock-master/ OD-stock-master-02 (1)(2)) */
export function failureMessage(n: FailureNotice): string {
  switch (n.kind) {
    case "gone":
      return `${n.itemName}の在庫は、もうありませんでした`;
    case "item_gone":
    case "master_gone":
      return `${n.itemName}は、もう削除されていました`;
    case "in_use":
      return `${n.itemName}は使用中になったため、削除できませんでした`;
    case "name_taken":
      return `同じ名前の${n.subject ?? "品物"}があるため、「${n.itemName}」${n.adding ? "を追加" : "に"}できませんでした`;
    case "undo_failed":
      return `${n.itemName}を元に戻せませんでした`;
    default:
      return `${n.itemName}を保存できませんでした。電波のよい場所で、もう一度お試しください。`;
  }
}

const WAIT_MS = 1000;
const isStockPath = (path: string) => path === "/stock" || path.startsWith("/stock/");

export function StockProvider({ children }: { children: React.ReactNode }) {
  const { householdId } = useAuth();
  const router = useRouter();
  const pathname = usePathname();
  // トップで押されて、まだ移っていない行き先
  const [pending, setPending] = useState<string | null>(null);
  const inStock = isStockPath(pathname);
  if (inStock && pending !== null) setPending(null);
  const active = inStock || pending !== null;
  const store = useMemo(() => (householdId && active ? new StockStore(householdId) : null), [householdId, active]);
  const [refill, setRefill] = useState<Refill | null>(null);

  useEffect(() => {
    if (!store) return;
    store.start();
    const off = store.onFailure((n) => notify(failureMessage(n)));
    return () => {
      off();
      store.stop();
    };
  }, [store]);

  const requestRefill = useCallback(
    (input: RegistrationInput) => {
      setRefill({ input, nonce: Date.now() });
      if (!pathname.replace(/\/$/, "").endsWith("/stock/item-new")) router.push(itemNewHref({ from: input.kind === "supply" ? "supply" : "stock" }));
    },
    [pathname, router],
  );
  const consumeRefill = useCallback(() => setRefill(null), []);

  const value = useMemo(() => ({ store, enter: setPending, refill, requestRefill, consumeRefill }), [store, refill, requestRefill, consumeRefill]);
  return (
    <StockContext.Provider value={value}>
      <ShoppingProvider stockStore={store}>
        <EntryHold store={store} target={pending ?? (inStock ? pathname : null)} pending={pending}>
          {children}
        </EntryHold>
      </ShoppingProvider>
      {store && <StockToaster />}
    </StockContext.Provider>
  );
}

const noStore = () => () => undefined;

/**
 * 倉庫に入るとき、行き先の主要な内容が揃うか 1 秒たつまで待つ(OD-stock-layout-04 A)。
 * トップから: トップのまま待って移る。直接開いたとき: 入口の門の「確かめ中」の画面のまま待つ。
 * 入ったあと(画面の間の移動、「もう一度」)は待たない。
 */
function EntryHold({ store, target, pending, children }: { store: StockStore | null; target: string | null; pending: string | null; children: React.ReactNode }) {
  const router = useRouter();
  const stockLoad = useSyncExternalStore(
    store ? store.subscribe : noStore,
    () => store?.getSnapshot().load ?? "loading",
    () => "loading" as const,
  );
  const shoppingLoad = useShoppingLoad();
  const path = target ?? "";
  // 買い物リストとメモは端末の写しだけで出せる。在庫登録は両方、ほかは倉庫だけ
  const settled = path.startsWith("/stock/shopping-")
    ? shoppingLoad !== "loading"
    : stockLoad !== "loading" && (!path.startsWith("/stock/check-in") || shoppingLoad !== "loading");
  const timedOut = useAfterDelay(target !== null && !settled, WAIT_MS);
  const [entered, setEntered] = useState<StockStore | null>(null);
  if (store && target !== null && (settled || timedOut) && entered !== store) setEntered(store);
  const ready = store !== null && entered === store;

  useEffect(() => {
    if (pending !== null && ready) router.push(pending);
  }, [pending, ready, router]);

  if (store && pending === null && !ready) return <CheckingView />;
  return <>{children}</>;
}

export function useStockContext(): StockContextValue {
  const v = useContext(StockContext);
  if (!v) throw new Error("useStock は StockProvider の中でだけ使える");
  return v;
}

export function useStock(): { store: StockStore; snapshot: StockSnapshot } {
  const { store } = useStockContext();
  if (!store) throw new Error("useStock は倉庫の画面の中でだけ使える");
  const snapshot = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);
  return { store, snapshot };
}

/** 条件が真になってから ms 経ったら true(1秒までは出さない、の判定) */
export function useAfterDelay(active: boolean, ms: number): boolean {
  const [elapsed, setElapsed] = useState(false);
  useEffect(() => {
    if (!active) return;
    const t = setTimeout(() => setElapsed(true), ms);
    return () => {
      clearTimeout(t);
      setElapsed(false);
    };
  }, [active, ms]);
  return active && elapsed;
}
