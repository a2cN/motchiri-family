import type { Metadata } from "next";
import { TagsView } from "@/components/recipes/form-views";

export const metadata: Metadata = { title: "タグを整理する" };

export default function Page() {
  return <TagsView />;
}
