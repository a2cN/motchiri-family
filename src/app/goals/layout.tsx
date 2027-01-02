import { GoalsProvider } from "@/components/goals/provider";

export default function GoalsLayout({ children }: { children: React.ReactNode }) {
  return <GoalsProvider>{children}</GoalsProvider>;
}
