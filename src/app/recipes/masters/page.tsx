import type { Metadata } from "next";
import { RecipeMastersView } from "@/components/recipes/form-views";

export const metadata: Metadata = { title: "ジャンルとカテゴリ" };

export default function Page() {
  return <RecipeMastersView />;
}
