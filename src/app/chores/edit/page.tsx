import type { Metadata } from "next";
import { Suspense } from "react";
import { ChoreEditView } from "@/components/chores/chore-edit-view";

export const metadata: Metadata = { title: "やることの編集" };

// ?id= は useSearchParams で読むので Suspense の中に置く(静的書き出し)
export default function Page() {
  return (
    <Suspense>
      <ChoreEditView />
    </Suspense>
  );
}
