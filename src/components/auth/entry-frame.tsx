import { Pic } from "@/components/stock/icons";
import { cn } from "cn";

// 入口の枠(ログイン画面、世帯に結びついていない画面、世帯を確かめられなかった画面)。
// 上寄せの1列。ヘッダーは置かない(docs の正典 auth「共通: 入口の枠」)。
export function EntryFrame({ children, centered = false }: { children: React.ReactNode; centered?: boolean }) {
  return (
    <main
      data-surface="grouped"
      className={cn(
        "flex w-full flex-1 flex-col bg-grouped px-4 pt-safe-top pb-safe text-foreground",
        centered && "justify-center",
      )}
    >
      {/* 上の余白は main の外ではなくここに置く(main の pt-safe-top に足すため。任意値の余白は使えない) */}
      <div className={cn("mx-auto w-full max-w-100", centered ? "pt-6" : "pt-16 md:pt-28 lg:pt-16")}>{children}</div>
    </main>
  );
}

/** 絵と名前。as="h1" のときは、この画面の題名(ログイン) */
export function NameRow({ as: Tag = "p" }: { as?: "h1" | "p" }) {
  return (
    <div className="flex flex-col items-center text-center">
      <Pic size="hero">🧺</Pic>
      <Tag className={cn("mt-3", Tag === "h1" ? "type-title" : "text-base font-strong text-muted-foreground")}>もっちりファミリー</Tag>
    </div>
  );
}
