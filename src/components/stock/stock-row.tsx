import Link from "next/link";
import { cn } from "cn";
import { Pic } from "./icons";

/** 品物の行(食材・日用品・品物の一覧)。左に絵と名前(押すと編集)、右に ± や残量。before は絵の左(期限順の日付) */
export function ItemRow({ href, name, pic, sub, before, children }: { href: string; name: string; pic: string; sub?: React.ReactNode; before?: React.ReactNode; children?: React.ReactNode }) {
  return (
    <li className="flex min-h-13.5 items-center gap-2">
      <Link href={href} aria-label={`${name}を編集`} className="press flex min-h-13.5 min-w-0 flex-1 items-center text-foreground no-underline">
        {before}
        <Pic>{pic}</Pic>
        <span className="ml-2.5 min-w-0 py-1.5">
          <span data-item-name="" className="block text-base leading-snug break-words">{name}</span>
          {sub && <span className="block text-xs text-muted-foreground">{sub}</span>}
        </span>
      </Link>
      {children}
    </li>
  );
}

/** ± を使わない単位(g など)の数。± と同じ幅の中央に置く */
export function PlainQuantity({ children, className }: { children: React.ReactNode; className?: string }) {
  return <span data-quantity="" className={cn("w-30 shrink-0 text-center text-sm font-medium", className)}>{children}</span>;
}
