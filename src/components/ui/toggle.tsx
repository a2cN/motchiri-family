"use client"

import { Toggle as TogglePrimitive } from "@base-ui/react/toggle"
import { CheckIcon } from "lucide-react"
import { cn } from "cn"

// 1つで入り・切りするボタン(「いつもの」など)。見た目 30px、押せる範囲 44px。入っていれば面 primary と ✓
function Toggle({ className, children, ...props }: TogglePrimitive.Props) {
  return (
    <TogglePrimitive
      data-slot="toggle"
      className={cn(
        "group/toggle press flex h-11 min-w-11 shrink-0 items-center outline-none select-none focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring",
        className
      )}
      {...props}
    >
      <span className="flex h-7.5 min-w-22 items-center justify-center gap-1 rounded-control bg-muted px-2 type-note whitespace-nowrap text-muted-foreground group-aria-pressed/toggle:bg-primary group-aria-pressed/toggle:font-strong group-aria-pressed/toggle:text-primary-foreground">
        <CheckIcon aria-hidden="true" strokeWidth={3} className="hidden size-3.5 group-aria-pressed/toggle:block" />
        {children}
      </span>
    </TogglePrimitive>
  )
}

export { Toggle }
