import * as React from "react"
import { Input as InputPrimitive } from "@base-ui/react/input"
import { cn } from "cn"

// 高さ 44px、文字 16px(iPhone が拡大しない)、面 muted、枠なし、角 rounded-field。
// bare: 面も余白も無い欄(設定の行の中)。
function Input({ className, type, bare = false, ...props }: React.ComponentProps<"input"> & { bare?: boolean }) {
  return (
    <InputPrimitive
      type={type}
      data-slot="input"
      className={cn(
        "h-11 w-full min-w-0 appearance-none text-base text-foreground outline-none placeholder:text-muted-foreground placeholder:opacity-100 focus-visible:outline-2 focus-visible:outline-ring aria-invalid:text-destructive disabled:pointer-events-none disabled:opacity-50",
        bare ? "rounded-check bg-transparent focus-visible:outline-offset-0" : "rounded-field bg-muted px-3 focus-visible:outline-offset-2",
        className
      )}
      {...props}
    />
  )
}

export { Input }
