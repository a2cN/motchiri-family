import { cn } from "cn";

// 設定の行のまとまり(正典 ui-refresh)。白い面に行を並べ、行の間だけ線で区切る(線は左を 16px 空ける)。
export function Group({ className, children, ...props }: React.ComponentProps<"div">) {
  return (
    <div data-group-card="" className={cn("divide-y divide-border rounded-lg bg-card pl-4 text-card-foreground", className)} {...props}>
      {children}
    </div>
  );
}

/** 見出しの付いたまとまり。右に補足、下に説明の文 */
export function GroupSection({ title, aside, note, className, children, ...props }: Omit<React.ComponentProps<"section">, "title"> & { title?: string; aside?: React.ReactNode; note?: React.ReactNode }) {
  return (
    <section className={cn("mt-5 first:mt-0", className)} {...props}>
      {title && (
        <div className="flex items-baseline justify-between gap-3 px-4 pb-1.5 type-note text-muted-foreground">
          <h2 className="font-strong">{title}</h2>
          {aside && <span>{aside}</span>}
        </div>
      )}
      {children}
      {note && <p className="mx-4 mt-1.5 text-xs text-muted-foreground">{note}</p>}
    </section>
  );
}

/** 一覧のまとまり(白地に、見出しと下線)。 */
export function ListSection({ title, aside, className, children, ...props }: Omit<React.ComponentProps<"section">, "title"> & { title: string; aside?: React.ReactNode }) {
  return (
    <section className={cn("pt-3.5", className)} {...props}>
      <div className="flex items-baseline gap-1.5 border-b border-border pb-1.5">
        <h2 className="type-section font-strong">{title}</h2>
        {aside && <span className="type-note text-muted-foreground">{aside}</span>}
      </div>
      <ul className="pt-0.5">{children}</ul>
    </section>
  );
}
