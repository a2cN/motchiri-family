import type { Metadata } from "next";
import { ChoreListView } from "@/components/chores/chore-list-view";

export const metadata: Metadata = { title: "やること" };

export default function Page() {
  return <ChoreListView />;
}
