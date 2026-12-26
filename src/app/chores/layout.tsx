import { ChoresProvider } from "@/components/chores/chores-provider";

export default function ChoresLayout({ children }: { children: React.ReactNode }) {
  return <ChoresProvider>{children}</ChoresProvider>;
}
