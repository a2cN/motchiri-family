import { Button as ButtonPrimitive } from "@base-ui/react/button"
import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "cn"

// shadcn/ui(Base UI)の button を、正典(ui-refresh)の部品に合わせて直したもの。
// 押せる範囲は 44px 以上(UI-03)。押している間は薄くする。フォーカスの輪は ring の 2px + 外に 2px。
const buttonVariants = cva(
  "press inline-flex shrink-0 items-center justify-center gap-1.5 whitespace-nowrap no-underline outline-none select-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:pointer-events-none disabled:opacity-50",
  {
    variants: {
      variant: {
        // その画面で一番してほしいこと(1画面に1〜2か所)
        // font-strong と font-normal を同じ文字列に入れない(cn が font-strong を文字の種類と見て、太さと食い違うため)
        default: "bg-primary font-strong text-primary-foreground",
        // 控えめな面のボタン
        secondary: "bg-muted font-strong text-accent-strong",
        // 文字・記号だけのボタン
        ghost: "bg-transparent text-accent-strong",
        // 弱い文字だけのボタン
        quiet: "bg-transparent text-muted-foreground",
        // 消す・削除
        danger: "bg-transparent text-destructive",
      },
      size: {
        default: "h-12 min-w-11 rounded-lg px-6 text-base",
        // 文字だけのボタン用: 高さ 44px
        text: "h-11 min-w-11 rounded-control px-2 type-section",
        // 記号だけ: 44×44px
        icon: "size-11 rounded-control",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
)

function Button({
  className,
  variant = "default",
  size = "default",
  ...props
}: ButtonPrimitive.Props & VariantProps<typeof buttonVariants>) {
  return (
    <ButtonPrimitive
      data-slot="button"
      className={cn(buttonVariants({ variant, size, className }))}
      {...props}
    />
  )
}

export { Button, buttonVariants }
