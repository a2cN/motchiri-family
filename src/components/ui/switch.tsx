"use client"

import { Switch as SwitchPrimitive } from "@base-ui/react/switch"
import { cn } from "cn"

// 入り・切り。見た目 50×30px、押せる範囲は高さ 44px。
function Switch({ className, ...props }: SwitchPrimitive.Root.Props) {
  return (
    <SwitchPrimitive.Root
      data-slot="switch"
      className={cn(
        "group/switch flex h-11 w-12.5 shrink-0 items-center rounded-control outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
        className
      )}
      {...props}
    >
      <span className="flex h-7.5 w-full items-center rounded-full bg-input p-0.5 transition-colors duration-150 group-data-checked/switch:bg-accent-strong motion-reduce:transition-none">
        <SwitchPrimitive.Thumb className="block size-6.5 rounded-full bg-card transition-transform duration-150 data-checked:translate-x-5 motion-reduce:transition-none" />
      </span>
    </SwitchPrimitive.Root>
  )
}

export { Switch }
