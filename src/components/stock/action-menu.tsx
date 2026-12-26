"use client";

import { Menu } from "@base-ui/react/menu";
import { useRef } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "cn";
import { MoreIcon } from "./icons";

// 右上の ⋯ のメニュー(正典 ui-refresh)。
export type MenuAction = {
  label: string;
  onSelect: () => void;
  danger?: boolean;
  /** 閉じたあと、フォーカスを ⋯ に戻さない(開いた欄の autoFocus から取り返さない) */
  keepFocus?: boolean;
};

export function ActionMenu({ label, actions }: { label: string; actions: MenuAction[] }) {
  const keep = useRef(false);
  return (
    <Menu.Root modal={false}>
      <Menu.Trigger render={<Button type="button" variant="ghost" size="icon" aria-label={label} />}>
        <MoreIcon />
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Positioner align="end" sideOffset={2} collisionPadding={12} className="z-30">
          <Menu.Popup
            finalFocus={() => {
              const stay = keep.current;
              keep.current = false;
              return !stay;
            }}
            className="w-62 overflow-hidden rounded-lg bg-popover text-popover-foreground shadow-menu outline-none"
          >
            {actions.map((a) => (
              <Menu.Item
                key={a.label}
                className={cn(
                  "flex min-h-11.5 w-full cursor-default items-center border-t border-border px-4 text-base outline-none first:border-t-0 data-highlighted:bg-accent",
                  a.danger && "text-destructive",
                )}
                onClick={() => {
                  keep.current = a.keepFocus === true;
                  a.onSelect();
                }}
              >
                {a.label}
              </Menu.Item>
            ))}
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  );
}
