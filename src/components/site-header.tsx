import Link from "next/link";
import { LogoutButton } from "@/components/auth/logout-button";
import { BackIcon } from "@/components/stock/icons";

const FRAME = "mx-auto w-full max-w-[712px] px-5 pt-safe-top";

// トップ用のヘッダー。ここの「もっちりファミリー」がこの画面の h1。リンクにしない(今いる画面)。
// 右上にログアウト(OD-auth-household-16 B。docs の正典 auth)。
export function PortalHeader() {
  return (
    <header className={FRAME}>
      <div className="flex h-11 items-center justify-end md:mt-7">
        <LogoutButton />
      </div>
      <h1 className="type-title">もっちりファミリー</h1>
    </header>
  );
}

// トップへ戻るリンクのヘッダー。枠なしで起動すると戻るボタンが無いので、画面の中に置く。
export function BackHeader() {
  return (
    <header className={FRAME}>
      <Link href="/" className="press -ml-2 inline-flex h-11 min-w-11 items-center gap-0.5 pr-2.5 text-base text-accent-strong no-underline md:mt-7">
        <BackIcon />
        トップ
      </Link>
    </header>
  );
}

export function Main({ children }: { children: React.ReactNode }) {
  return <main className="mx-auto w-full max-w-[712px] flex-1 px-4 pt-4.5 pb-safe">{children}</main>;
}
