import type { Metadata } from "next";
import { Suspense } from "react";
import { NoteEditView } from "@/components/chores/note-form";

export const metadata: Metadata = { title: "覚書の編集" };

// ?id= は useSearchParams で読むので Suspense の中に置く(静的書き出し)
export default function Page() {
  return (
    <Suspense>
      <NoteEditView />
    </Suspense>
  );
}
