"use client";

import { useEffect, useState } from "react";

// 確かめ中(OD-auth-household-12 A)。起動時の画面と同じ構図(中央に「も」、その下に「もっちりファミリー」)。
// 1秒を超えたら「確かめています…」を出す。この画面のあいだ、守られた画面の中身は描かない。
// 入口の門から倉庫の読み込みの待ちへ、同じ見た目のまま引き継ぐ(部品は作り直されるので、文字が出ていたかだけを覚える)
let slowShown = false;
let forget: ReturnType<typeof setTimeout> | undefined;

export function CheckingView() {
  const [slow, setSlow] = useState(() => slowShown);
  useEffect(() => {
    clearTimeout(forget);
    const t = setTimeout(() => {
      slowShown = true;
      setSlow(true);
    }, 1000);
    return () => {
      clearTimeout(t);
      forget = setTimeout(() => (slowShown = false), 0);
    };
  }, []);

  return (
    <main className="flex w-full flex-1 flex-col bg-background px-6 pb-safe text-foreground">
      <div role="status" className="flex flex-1 flex-col items-center justify-center">
        <span aria-hidden="true" className="font-heading text-foreground" style={{ fontSize: "20vmin", lineHeight: 1 }}>
          も
        </span>
        <h1 className="mt-6 text-xl font-heading">もっちりファミリー</h1>
        {slow ? <p className="mt-4 text-base text-muted-foreground">確かめています…</p> : null}
      </div>
    </main>
  );
}
