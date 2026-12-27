import type { Metadata } from "next";
import { ChoreNewView } from "@/components/chores/chore-new-view";

export const metadata: Metadata = { title: "やることの追加" };

export default function Page() {
  return <ChoreNewView />;
}
