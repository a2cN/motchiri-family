import type { Metadata } from "next";
import { PickView } from "@/components/recipes/plan-views";

export const metadata: Metadata = { title: "レシピを足す" };

export default function Page() {
  return <PickView />;
}
