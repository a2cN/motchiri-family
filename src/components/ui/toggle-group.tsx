"use client"

import * as React from "react"
import { Toggle as TogglePrimitive } from "@base-ui/react/toggle"
import { ToggleGroup as ToggleGroupPrimitive } from "@base-ui/react/toggle-group"
import { cn } from "cn"

// 1つ選ぶ型の並び。見た目は2つ:
// segments: 灰色の溝の上で、選んだ所だけ白く持ち上がる(見た目 32px、押せる範囲 44px)
// text: 文字だけ。選んだ所は accent-strong の太字(リストの切り替え、ジャンルでの絞り込み、候補)
type Look = "segments" | "text"
const LookContext = React.createContext<Look>("segments")

function ToggleGroup({ className, look = "segments", ...props }: ToggleGroupPrimitive.Props & { look?: Look }) {
  return (
    <LookContext.Provider value={look}>
      <ToggleGroupPrimitive
        data-slot="toggle-group"
        className={cn(
          look === "segments"
            ? "relative flex h-11 items-center before:absolute before:inset-x-0 before:inset-y-1.5 before:rounded-control before:bg-muted"
            : "flex flex-row items-center gap-x-4",
          className
        )}
        {...props}
      />
    </LookContext.Provider>
  )
}

const BASE = "group/item relative flex h-11 min-w-11 items-center justify-center whitespace-nowrap outline-none select-none focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring disabled:pointer-events-none disabled:opacity-50"

function ToggleGroupItem({ className, children, ...props }: TogglePrimitive.Props) {
  const look = React.useContext(LookContext)
  return (
    <TogglePrimitive
      data-slot="toggle-group-item"
      className={cn(
        BASE,
        look === "segments"
          ? "flex-1 px-0.5 type-note"
          : "press min-w-11 justify-start type-section text-muted-foreground aria-pressed:font-strong aria-pressed:text-accent-strong",
        className
      )}
      {...props}
    >
      {look === "segments" ? (
        <span className="flex h-7 flex-1 items-center justify-center rounded-segment px-2.5 group-aria-pressed/item:bg-segment group-aria-pressed/item:font-strong group-aria-pressed/item:shadow-segment">
          {children}
        </span>
      ) : (
        children
      )}
    </TogglePrimitive>
  )
}

export { ToggleGroup, ToggleGroupItem }
