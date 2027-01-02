"use client";

import { Dialog } from "@base-ui/react/dialog";
import { Button } from "@/components/ui/button";

/** 下から出る面。題名と「閉じる」を持つ */
export function BottomSheet({ title, open, onClose, children }: { title: string; open: boolean; onClose: () => void; children: React.ReactNode }) {
  return (
    <Dialog.Root open={open} onOpenChange={(o) => !o && onClose()}>
      <Dialog.Portal>
        <Dialog.Backdrop className="fixed inset-0 z-40 bg-overlay" />
        <Dialog.Popup className="fixed inset-x-0 bottom-0 z-50 mx-auto max-h-[82dvh] w-full max-w-140 overflow-y-auto rounded-t-lg bg-popover px-5 pt-1.5 pb-safe text-popover-foreground shadow-menu outline-none">
          <div className="flex h-11 items-center justify-between">
            <Dialog.Title className="text-base font-strong">{title}</Dialog.Title>
            <Dialog.Close render={<Button type="button" variant="ghost" size="text" className="-mr-2" />}>閉じる</Dialog.Close>
          </div>
          {children}
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
