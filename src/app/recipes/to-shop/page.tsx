import type { Metadata } from "next";
import { ToShopView } from "@/components/recipes/plan-views";

export const metadata: Metadata = { title: "材料を買い物へ" };

export default function Page() {
  return <ToShopView />;
}
