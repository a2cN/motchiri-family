import type { Metadata } from "next";
import { RecipeListView } from "@/components/recipes/list-views";

export const metadata: Metadata = { title: "レシピ" };

export default function Page() {
  return <RecipeListView />;
}
