"use client";

import Link from "next/link";
import { useStockContext } from "@/components/stock/stock-provider";

// トップの入口のリンク。倉庫は、読み込みが揃うか 1 秒たつまでトップのまま待ってから移る(OD-stock-layout-04 A)。
// 新しいタブで開く操作(修飾キー)では onNavigate は呼ばれず、ふつうのリンクのまま。
export function ModuleLink({ href, ...props }: { href: string; className?: string; children: React.ReactNode }) {
  const { enter } = useStockContext();
  return (
    <Link
      href={href}
      onNavigate={(e) => {
        if (!href.startsWith("/stock/")) return;
        e.preventDefault();
        enter(href);
      }}
      {...props}
    />
  );
}
