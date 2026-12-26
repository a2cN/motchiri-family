"use client"

import { AlertDialog } from "@base-ui/react/alert-dialog"
import { Dialog } from "@base-ui/react/dialog"
import { Button } from "@/components/ui/button"

// 重ねて出す面(正典 docs/design/chores/)。後ろは inverse を薄く重ねる。Esc・後ろを押す・キャンセルで閉じる。
const BACKDROP = "fixed inset-0 z-50 bg-inverse/35"

/** 下から出る面。iPad では中央。中身は開くたびに作り直される(前の入力を持ち越さない) */
export function Sheet({ open, onClose, title, action, children }: { open: boolean; onClose: () => void; title: string; action?: React.ReactNode; children: React.ReactNode }) {
  return (
    <Dialog.Root open={open} onOpenChange={(next) => !next && onClose()}>
      <Dialog.Portal>
        <Dialog.Backdrop className={BACKDROP} />
        <Dialog.Popup
          className="fixed inset-x-0 bottom-0 z-50 max-h-[85dvh] overflow-y-auto rounded-t-lg bg-grouped px-4 pt-2 outline-none md:inset-x-auto md:top-1/2 md:bottom-auto md:left-1/2 md:w-120 md:-translate-1/2 md:rounded-lg"
          style={{ paddingBottom: "max(2rem, var(--safe-bottom))" }}
        >
          <div className="grid grid-cols-[1fr_auto_1fr] items-center pb-2">
            <Dialog.Close render={<Button type="button" variant="ghost" size="text" className="justify-self-start" />}>キャンセル</Dialog.Close>
            <Dialog.Title className="text-base font-strong">{title}</Dialog.Title>
            <div className="justify-self-end">{action}</div>
          </div>
          {children}
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  )
}

/** 削除の確認。戻せない操作の前に出す */
export function ConfirmDelete({ open, onClose, title, children, onConfirm }: { open: boolean; onClose: () => void; title: string; children: React.ReactNode; onConfirm: () => void }) {
  return (
    <AlertDialog.Root open={open} onOpenChange={(next) => !next && onClose()}>
      <AlertDialog.Portal>
        <AlertDialog.Backdrop className={BACKDROP} forceRender />
        <AlertDialog.Popup className="fixed top-1/2 left-1/2 z-50 w-75 max-w-[calc(100vw-2rem)] -translate-1/2 rounded-lg bg-card px-4 pt-5 pb-2 text-center outline-none">
          <AlertDialog.Title className="text-base font-strong break-words">{title}</AlertDialog.Title>
          <AlertDialog.Description className="mt-1.5 mb-3.5 text-sm text-muted-foreground">{children}</AlertDialog.Description>
          <div className="flex justify-around border-t border-border pt-1">
            <AlertDialog.Close render={<Button type="button" variant="ghost" size="text" className="flex-1 text-base" />}>キャンセル</AlertDialog.Close>
            <Button type="button" variant="danger" size="text" className="flex-1 text-base" onClick={onConfirm}>
              削除する
            </Button>
          </div>
        </AlertDialog.Popup>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  )
}
