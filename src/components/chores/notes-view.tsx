"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { ActionMenu } from "@/components/stock/action-menu";
import { EmptyState } from "@/components/stock/bits";
import { AddLink } from "@/components/stock/frame";
import { todayInJst } from "@/modules/stock/dates";
import { noteRows, shortDate } from "@/modules/chores/chores";
import { archiveHref, noteEditHref, noteNewHref, notesHref } from "@/modules/chores/routes";
import { ChoreFrame, useOnlineGuard } from "./bits";
import { useChores } from "./chores-provider";

/** サーバーの時刻を、日本時間の「12/24」にする */
const dayOf = (timestamp: string, today: string) => shortDate(todayInJst(new Date(timestamp)), today);

// 覚書の一覧(正典 docs/design/chores/ の 09・10・16)。更新が新しい順。
export function NotesView() {
  const router = useRouter();
  const { snapshot } = useChores();
  const notes = noteRows(snapshot.data.notes, false);
  return (
    <ChoreFrame
      active="notes"
      noun="覚書"
      level="top"
      title="覚書"
      actions={
        <>
          <AddLink href={noteNewHref} label="覚書を追加" />
          <ActionMenu label="その他" actions={[{ label: "アーカイブした覚書", onSelect: () => router.push(archiveHref) }]} />
        </>
      }
    >
      {notes.length === 0 ? (
        <EmptyState pic="📝" title="覚書はまだありません">
          右上の ＋ から追加できます。
        </EmptyState>
      ) : (
        <ul className="mt-2">
          {notes.map((n) => (
            <li key={n.id} className="border-b border-border">
              <Link href={noteEditHref(n.id)} className="press block py-3 text-foreground no-underline">
                <span className="block font-strong break-words">{n.title}</span>
                {n.body.trim() !== "" && <span className="mt-0.5 line-clamp-2 type-note break-words text-muted-foreground">{n.body}</span>}
                <span className="block text-xs text-muted-foreground">{dayOf(n.updatedAt, snapshot.today)} 更新</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </ChoreFrame>
  );
}

// アーカイブした覚書(正典の 12)。題名を押すと中身を見られる
export function ArchiveView() {
  const { store, snapshot } = useChores();
  const guard = useOnlineGuard();
  const notes = noteRows(snapshot.data.notes, true);
  return (
    <ChoreFrame active="notes" noun="覚書" backHref={notesHref} title="アーカイブした覚書">
      {notes.length === 0 ? (
        <EmptyState pic="📝" title="アーカイブした覚書はありません" />
      ) : (
        <ul className="mt-2">
          {notes.map((n) => (
            <li key={n.id} className="flex min-h-15 items-center gap-2 border-b border-border">
              <Link href={noteEditHref(n.id)} className="press flex min-h-15 min-w-0 flex-1 flex-col justify-center py-1.5 text-foreground no-underline">
                <span className="break-words">{n.title}</span>
                <span className="text-xs text-muted-foreground">{dayOf(n.archivedAt ?? n.updatedAt, snapshot.today)} にアーカイブ</span>
              </Link>
              <Button type="button" variant="ghost" size="text" className="px-0 text-sm" aria-label={`${n.title}を戻す`} onClick={() => guard() && store.setNoteArchived(n.id, false)}>
                <span className="flex h-7.5 items-center rounded-control bg-muted px-3.5 font-strong">戻す</span>
              </Button>
            </li>
          ))}
        </ul>
      )}
    </ChoreFrame>
  );
}
