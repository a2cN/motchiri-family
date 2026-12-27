import type { Metadata } from "next";
import { NoteNewView } from "@/components/chores/note-form";

export const metadata: Metadata = { title: "覚書の追加" };

export default function Page() {
  return <NoteNewView />;
}
