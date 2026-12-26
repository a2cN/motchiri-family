"use client";

import { createContext, useContext, useEffect, useMemo, useSyncExternalStore } from "react";
import { useAuth } from "@/components/auth/auth-context";
import { notify } from "@/components/stock/bits";
import { StockToaster } from "@/components/stock/frame";
import { ChoreStore, type ChoreFailure, type ChoreSnapshot } from "@/modules/chores/store";

// やることの store の Provider。src/app/chores/layout.tsx に置き、モジュールの画面の間を移っても同じ store を使う。
const ChoreContext = createContext<ChoreStore | null>(null);

export const failureMessage = ({ kind, label }: ChoreFailure): string =>
  kind === "gone" ? `${label}は、もう削除されていました` : `${label}を保存できませんでした。電波のよい場所で、もう一度お試しください。`;

export function ChoresProvider({ children }: { children: React.ReactNode }) {
  const { householdId } = useAuth();
  const store = useMemo(() => (householdId ? new ChoreStore(householdId) : null), [householdId]);
  useEffect(() => {
    if (!store) return;
    store.start();
    const off = store.onFailure((f) => notify(failureMessage(f)));
    return () => {
      off();
      store.stop();
    };
  }, [store]);
  if (!store) return null;
  return (
    <ChoreContext.Provider value={store}>
      {children}
      <StockToaster />
    </ChoreContext.Provider>
  );
}

export function useChores(): { store: ChoreStore; snapshot: ChoreSnapshot } {
  const store = useContext(ChoreContext);
  if (!store) throw new Error("useChores は ChoresProvider の中でだけ使える");
  const snapshot = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);
  return { store, snapshot };
}
