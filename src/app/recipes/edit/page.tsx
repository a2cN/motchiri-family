import type { Metadata } from "next";
import { Suspense } from "react";
import { RecipeEditView } from "@/components/recipes/form-views";

export const metadata: Metadata = { title: "レシピの編集" };

export default function Page() {
  return (
    <Suspense>
      <RecipeEditView />
    </Suspense>
  );
}
