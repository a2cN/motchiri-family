"use client"

import { Toaster as Sonner, type ToasterProps } from "sonner"

// 「元に戻す」の表示(40 の部品の表)。面 inverse、文字 inverse-foreground 16px、角 rounded-lg、
// 右に primary の文字の「元に戻す」(高さ 44px)。同時に1つ(visibleToasts)。6 秒(duration)。
// next-themes は使わない(明るさはトークンの値が受け持つ。src/lib/theme.ts)。生成された色の変数(--normal-bg など)は消し、
// unstyled にしてトークンのクラスだけで描く。
const Toaster = ({ ...props }: ToasterProps) => {
  return (
    <Sonner
      theme="light"
      position="bottom-center"
      duration={6000}
      visibleToasts={1}
      toastOptions={{
        unstyled: true,
        classNames: {
          toast:
            "flex min-h-12 w-full items-center gap-2 rounded-lg bg-inverse py-0.5 pr-1.5 pl-4 text-sm text-inverse-foreground",
          content: "flex-1 py-2",
          title: "text-sm",
          actionButton:
            "press inline-flex h-11 min-w-11 shrink-0 items-center justify-center rounded-control px-2.5 text-sm font-strong text-primary outline-none focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary",
        },
      }}
      {...props}
    />
  )
}

export { Toaster }
