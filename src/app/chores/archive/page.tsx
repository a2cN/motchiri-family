import type { Metadata } from "next";
import { ArchiveView } from "@/components/chores/notes-view";

export const metadata: Metadata = { title: "アーカイブした覚書" };

export default function Page() {
  return <ArchiveView />;
}
