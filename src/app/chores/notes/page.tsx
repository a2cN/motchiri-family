import type { Metadata } from "next";
import { NotesView } from "@/components/chores/notes-view";

export const metadata: Metadata = { title: "覚書" };

export default function Page() {
  return <NotesView />;
}
