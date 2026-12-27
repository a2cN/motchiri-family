"use client";

import { useEffect, useState } from "react";
import { useAuth } from "@/components/auth/auth-context";
import { fetchFailedDigest } from "@/lib/supabase/notifications";

// 週次通知を送れなかったときの知らせ(docs の正典 weekly-digest)。次の送信が成功するまで出し、閉じる操作は無い。
export function DigestWarning() {
  const { householdId } = useAuth();
  const [failed, setFailed] = useState<string | null>(null);

  useEffect(() => {
    if (!householdId) return;
    const controller = new AbortController();
    void fetchFailedDigest(householdId, controller.signal).then((date) => {
      if (!controller.signal.aborted) setFailed(date);
    });
    return () => controller.abort();
  }, [householdId]);

  if (!failed) return null;
  const day = new Date(`${failed}T00:00:00Z`);
  return (
    <div role="status" className="mb-3 rounded-lg bg-card px-4 py-3">
      <p className="text-base font-strong text-destructive">LINE の通知を送れませんでした</p>
      <p className="text-sm text-muted-foreground">
        {day.getUTCMonth() + 1}/{day.getUTCDate()}({"日月火水木金土"[day.getUTCDay()]})の分です。やることは、アプリで確かめてください。
      </p>
    </div>
  );
}
