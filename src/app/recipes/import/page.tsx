import type { Metadata } from "next";
import { Suspense } from "react";
import { RecipeImportView } from "@/components/recipes/form-views";

export const metadata: Metadata = { title: "取り込む" };

export default function Page() {
  return (
    <Suspense>
      <RecipeImportView />
    </Suspense>
  );
}
