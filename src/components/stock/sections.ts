import { BasketIcon, BottleIcon, BoxIcon, FridgeIcon, SlidersIcon, type SectionIcon } from "./icons";

// 倉庫の画面の並びの設定(30_architecture.md S-09)。下のタブ(tab: true。スマホと iPad 縦)と iPad 横のサイドバー(sidebar: true)は、ここから描く。
// 並び・ラベル・アイコンは承認済みの正典(docs/design/ui-refresh/)のとおり。下のタブは 3 つ、iPad 横のサイドバーは 5 項目。
export type StockSectionKey = "stock" | "supply" | "shopping-list" | "items" | "masters";
export type StockSection = { key: StockSectionKey; href: string; label: string; icon: SectionIcon; tab: boolean; sidebar: boolean };

/** 画面の枠(Frame)に渡す、モジュールの名前と項目 */
export type ModuleNav = { title: string; label: string; sections: readonly (Omit<StockSection, "key"> & { key: string })[] };

export const STOCK_SECTIONS: readonly StockSection[] = [
  { key: "stock", href: "/stock/", label: "食材", icon: FridgeIcon, tab: true, sidebar: true },
  { key: "supply", href: "/stock/supply/", label: "日用品", icon: BottleIcon, tab: true, sidebar: true },
  { key: "shopping-list", href: "/stock/shopping-list/", label: "買い物", icon: BasketIcon, tab: true, sidebar: true },
  { key: "items", href: "/stock/items/", label: "品物", icon: BoxIcon, tab: false, sidebar: true },
  { key: "masters", href: "/stock/masters/", label: "マスタ", icon: SlidersIcon, tab: false, sidebar: true },
];

export const STOCK_NAV: ModuleNav = { title: "もっちり倉庫", label: "倉庫の画面", sections: STOCK_SECTIONS };
