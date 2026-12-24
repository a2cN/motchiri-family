"use client";

import { createContext, useContext, useEffect, useMemo, useSyncExternalStore } from "react";
import { useAuth } from "@/components/auth/auth-context";
import { DexieShoppingLocal } from "@/lib/local/shopping-local";
import { ShoppingStore, type ShoppingFailureNotice } from "@/modules/shopping/store";
import type { ShoppingSnapshot } from "@/modules/shopping/types";
import { restockSource } from "@/modules/stock/restock";
import type { StockStore } from "@/modules/stock/store";
import { notify } from "./bits";

// 買い物リストの store の Provider(30_architecture.md Interfaces §6)。倉庫の Provider の内側に置き、倉庫の画面の間を移っても同じ store。
// 倉庫の store とは、品物の削除の控え(setShoppingHooks)と、手入力の候補(品物の名前の写し)でつなぐ。

const ShoppingContext = createContext<ShoppingStore | null>(null);

const noStore = () => () => undefined;

/** 拒まれた送信・元に戻せなかった文(docs/design/stock-shopping/ OD-stock-shopping-02 (6) A: 助言なし) */
export function shoppingFailureMessage(n: ShoppingFailureNotice): string {
  return n.kind === "undo_failed" ? `${n.itemName}を元に戻せませんでした` : `${n.itemName}を保存できませんでした`;
}

export function ShoppingProvider({ stockStore, children }: { stockStore: StockStore | null; children: React.ReactNode }) {
  const { householdId, userId } = useAuth();
  const active = stockStore !== null;
  // 端末のデータは Dexie(part 2)。持ち主(世帯・利用者)が違う写しは、使う前に消える(L-19)
  const store = useMemo(
    () => (householdId && active ? new ShoppingStore(householdId, { local: new DexieShoppingLocal({ householdId, userId }) }) : null),
    [householdId, userId, active],
  );

  useEffect(() => {
    if (!store || !stockStore) return;
    store.start();
    stockStore.setShoppingHooks(store);
    const off = store.onFailure((n) => notify(shoppingFailureMessage(n)));
    // 手入力の候補・「いつもの・減ったものを追加」の中身・ジャンルの順: 倉庫の store が読み込めたら、品物の写しを渡す(読むだけ。ADR 0004 §1)
    const feed = () => {
      const snap = stockStore.getSnapshot();
      if (snap.load === "ready") {
        store.setCatalog(
          snap.data.items
            .map((i) => ({ id: i.id, name: i.name, itemKind: i.itemKind, autoSource: restockSource(i, snap.data.stocks), genreId: i.genreId }))
            .sort((a, b) => a.name.localeCompare(b.name, "ja")),
          snap.genreGroups,
        );
      }
    };
    feed();
    const unsubscribe = stockStore.subscribe(feed);
    return () => {
      unsubscribe();
      off();
      stockStore.setShoppingHooks(null);
      store.stop();
    };
  }, [store, stockStore]);

  return <ShoppingContext.Provider value={store}>{children}</ShoppingContext.Provider>;
}

export function useShopping(): { store: ShoppingStore; snapshot: ShoppingSnapshot } {
  const store = useContext(ShoppingContext);
  if (!store) throw new Error("useShopping は ShoppingProvider の中でだけ使える");
  const snapshot = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);
  return { store, snapshot };
}

/** 入るときの待ちの判定用。電波が無く、端末に写しも無いと分かったら、待たずに「ローカルが空」のカードを出す(error と同じ扱い) */
export function useShoppingLoad(): ShoppingSnapshot["load"] {
  const store = useContext(ShoppingContext);
  const read = () => {
    const s = store?.getSnapshot();
    if (!s) return "loading" as const;
    return s.load === "loading" && s.connection === "offline" && s.localLoaded ? ("error" as const) : s.load;
  };
  return useSyncExternalStore(store ? store.subscribe : noStore, read, () => "loading" as const);
}
