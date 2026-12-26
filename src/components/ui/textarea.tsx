import * as React from "react"
import { cn } from "cn"

// 文字 16px。面は無く、置いた所の地にそのまま書く。
function Textarea({ className, ...props }: React.ComponentProps<"textarea">) {
  return (
    <textarea
      data-slot="textarea"
      className={cn(
        "block min-h-24 w-full resize-none rounded-check bg-transparent text-base leading-[1.7] text-foreground outline-none placeholder:text-muted-foreground placeholder:opacity-100 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring disabled:pointer-events-none disabled:opacity-50",
        className
      )}
      {...props}
    />
  )
}

export { Textarea }
