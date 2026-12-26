import type { Metadata } from "next";
import { Suspense } from "react";
import { RecipeDetailView } from "@/components/recipes/list-views";

export const metadata: Metadata = { title: "レシピ" };

export default function Page() {
  return (
    <Suspense>
      <RecipeDetailView />
    </Suspense>
  );
}
