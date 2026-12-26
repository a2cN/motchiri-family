import type { Metadata } from "next";
import { SuggestView } from "@/components/recipes/plan-views";

export const metadata: Metadata = { title: "おすすめ" };

export default function Page() {
  return <SuggestView />;
}
