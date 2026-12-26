import type { Metadata } from "next";
import Link from "next/link";
import { BackHeader, Main } from "@/components/site-header";

export const metadata: Metadata = { title: "ページが見つかりません" };

export default function NotFound() {
  return (
    <>
      <BackHeader />
      <Main>
        <h1 className="type-title">ページが見つかりません</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          アドレスがまちがっているか、ページが移動しました。
        </p>
        <Link
          href="/"
          className="mt-4 inline-flex min-h-11 items-center press text-base text-accent-strong no-underline"
        >
          トップへもどる
        </Link>
      </Main>
    </>
  );
}
