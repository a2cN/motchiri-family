import type { Metadata } from "next";
import { GenreOrderView } from "@/components/stock/genre-order-view";

export const metadata: Metadata = { title: "ジャンルの並び順" };

export default function GenreOrderPage() {
  return <GenreOrderView />;
}
