import type { Metadata } from "next";
import { Suspense } from "react";
import { GoalsScreens } from "@/components/goals/screens";

export const metadata: Metadata = { title: "がんばる" };

export default function Page() {
  return (
    <Suspense>
      <GoalsScreens />
    </Suspense>
  );
}
