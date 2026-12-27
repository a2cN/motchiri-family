"use client";

import { useSyncExternalStore } from "react";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { THEME_CHOICES, readTheme, setTheme, subscribeTheme, type ThemeChoice } from "@/lib/theme";

/** トップの「画面の明るさ」(正典 docs design/dark-mode の案 A) */
export function ThemeSwitch() {
  const choice = useSyncExternalStore(subscribeTheme, readTheme, () => "auto" as const);
  return (
    <section className="pt-7">
      <h2 id="theme-label" className="px-1 pb-1 type-note text-muted-foreground">画面の明るさ</h2>
      <ToggleGroup aria-labelledby="theme-label" value={[choice]} onValueChange={(v) => v[0] && setTheme(v[0] as ThemeChoice)}>
        {THEME_CHOICES.map(([value, label]) => (
          <ToggleGroupItem key={value} value={value}>{label}</ToggleGroupItem>
        ))}
      </ToggleGroup>
    </section>
  );
}
