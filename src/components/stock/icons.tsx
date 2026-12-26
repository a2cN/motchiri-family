import { ChevronDown, ChevronLeft, ChevronRight, Ellipsis, Minus, Plus, type LucideProps } from "lucide-react";
import { cn } from "cn";

// 記号(正典 ui-refresh)。操作は丸い端の線、下のタブとサイドバーは塗りの形。すべて飾り(名前は aria-label か文字で添える)。
const line = (Icon: typeof Plus, size: string, stroke: number) =>
  function LineIcon({ className, ...props }: LucideProps) {
    return <Icon aria-hidden="true" strokeWidth={stroke} className={cn("shrink-0", size, className)} {...props} />;
  };
export const BackIcon = line(ChevronLeft, "size-6", 2);
export const PlusIcon = line(Plus, "size-4.5", 2.2);
export const MinusIcon = line(Minus, "size-4", 2.2);
export const StepPlusIcon = line(Plus, "size-4", 2.2);
export const DownIcon = line(ChevronDown, "size-4", 2);
export const NextIcon = line(ChevronRight, "size-4", 2);
export const MoreIcon = line(Ellipsis, "size-5.5", 2.4);

export type SectionIcon = (props: { className?: string }) => React.ReactNode;
const solid = (path: React.ReactNode): SectionIcon =>
  function SolidIcon({ className }) {
    return (
      <svg aria-hidden="true" viewBox="0 0 24 24" fill="currentColor" className={cn("shrink-0", className)}>
        {path}
      </svg>
    );
  };
export const FridgeIcon = solid(
  <path d="M8 2h8a2.5 2.5 0 0 1 2.5 2.5V9h-13V4.500A2.500 2.500 0 0 1 8 2zM5.500 10.500h13v9A2.500 2.500 0 0 1 16 22H8a2.500 2.500 0 0 1-2.500-2.500z" />,
);
export const BottleIcon = solid(
  <path d="M9.500 2h5v4h-5zM8.500 7.500h7A3 3 0 0 1 18 10.500V19.500A2.500 2.500 0 0 1 15.500 22h-7A2.500 2.500 0 0 1 6 19.500v-9A3 3 0 0 1 8.500 7.500z" />,
);
export const BasketIcon = solid(
  <path d="M7.200 9.500 10.300 3.600l1.700.9-2.600 5h5.200l-2.600-5 1.700-.9 3.100 5.900H21a1 1 0 0 1 1 1.200l-1.800 8.500A2.300 2.300 0 0 1 18 21H6a2.300 2.300 0 0 1-2.200-1.800L2 10.700A1 1 0 0 1 3 9.500z" />,
);
export const BoxIcon = solid(
  <path d="M3 7.500 12 3l9 4.500-9 4.500zM2.500 9.300 11 13.500V22l-7.300-3.700A2 2 0 0 1 2.500 16.500zM21.500 9.300 13 13.500V22l7.300-3.700a2 2 0 0 0 1.200-1.800z" />,
);
export const SlidersIcon = solid(
  <path
    d="M4 7h9M18 7h2M4 17h2M11 17h9M15.500 4.500a2.500 2.500 0 1 0 0 5 2.500 2.500 0 0 0 0-5zM8.500 14.500a2.500 2.500 0 1 0 0 5 2.500 2.500 0 0 0 0-5z"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
  />,
);

export const ChoreIcon = solid(
  <path d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm-1.200 14.200-3.900-3.900 1.700-1.700 2.200 2.200 4.800-4.800 1.700 1.700z" />,
);
export const NoteIcon = solid(
  <path d="M6 2h9l5 5v13a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2zm2 10v1.800h8V12zm0 4v1.800h6V16z" />,
);

/** 品物・ジャンルの絵。飾りなので読み上げない。size: 在庫の行 26px、買い物の行 22px、品物の編集 38px、空の画面 56px */
const PIC = { md: ["w-7.5", 26], sm: ["w-6.5", 22], lg: ["w-11", 32], xl: ["w-12", 38], hero: ["w-auto", 56] } as const;
export function Pic({ children, size = "md", className }: { children: string; size?: keyof typeof PIC; className?: string }) {
  return (
    <span aria-hidden="true" data-pic="" className={cn("shrink-0 text-center leading-none", PIC[size][0], className)} style={{ fontSize: PIC[size][1] }}>
      {children}
    </span>
  );
}
