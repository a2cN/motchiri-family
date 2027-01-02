"use client";

import { useSearchParams } from "next/navigation";
import { CalendarScreen } from "./calendar-screen";
import { NewScreen, PastScreen, SettingsScreen, StampScreen } from "./settings-screens";

export function GoalsScreens() {
  const params = useSearchParams();
  const view = params.get("v");
  if (view === "new") return <NewScreen />;
  if (view === "set") return <SettingsScreen />;
  if (view === "stamp") return <StampScreen key={params.get("s")} id={params.get("s")} />;
  if (view === "past") return <PastScreen />;
  return <CalendarScreen />;
}
