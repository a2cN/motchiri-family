import { RecipesProvider } from "@/components/recipes/provider";

export default function RecipesLayout({ children }: { children: React.ReactNode }) {
  return <RecipesProvider>{children}</RecipesProvider>;
}
