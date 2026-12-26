import type { Metadata } from "next";
import { PlanView } from "@/components/recipes/plan-views";

export const metadata: Metadata = { title: "献立" };

export default function Page() {
  return <PlanView />;
}
