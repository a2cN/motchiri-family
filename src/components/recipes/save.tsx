"use client";

import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Sheet } from "./parts";
import { useRecipes, type Act } from "./provider";

// ---- 保存を待つ間(OD-recipes-25) ----
/** 保存する。待つ間は saving。ok = 保存できた、here = まだこの画面にいる(離れたあとは、画面を移さない) */
export function useSave() {
  const { act } = useRecipes();
  const here = useRef(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    here.current = true;
    return () => {
      here.current = false;
    };
  }, []);
  const save = async (a: Act) => {
    setSaving(true);
    setError(null);
    const ok = await act({ ...a, onFail: setError });
    if (!ok) setSaving(false);
    return ok && here.current;
  };
  return { save, saving, error };
}

/** 画面の主なボタン。待つ間は押せない。失敗の文はすぐ上に出す(下の知らせだと、押し直すボタンが隠れる) */
export function SaveButton({ saving, error, disabled, className, onClick, children }: { saving: boolean; error: string | null; disabled?: boolean; className?: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <div className={className}>
      {error && <p role="alert" className="pb-2 text-sm text-destructive">{error}</p>}
      <Button type="button" className="w-full" disabled={saving || disabled} aria-busy={saving || undefined} onClick={onClick}>
        {saving ? "保存しています" : children}
      </Button>
    </div>
  );
}

// ---- 書きかけで離れるとき(OD-recipes-17) ----
/**
 * dirty の間、画面のリンク・ブラウザの戻る・再読み込みを止めて確かめる。
 * ブラウザの戻るは止められないので、同じ画面の履歴を1つ足し、戻られたらそれだけが消えるようにする。
 */
export function useUnsaved(dirty: boolean, saving = false) {
  const [pending, setPending] = useState<(() => void) | null>(null);
  const armed = useRef(false);
  const passing = useRef(false);

  useEffect(() => {
    if (!dirty) return;
    if (!armed.current) {
      window.history.pushState(null, "");
      armed.current = true;
    }
    const ask = (fn: () => void) => setPending(() => fn);
    const click = (e: MouseEvent) => {
      const link = e.target instanceof Element ? e.target.closest("a") : null;
      if (passing.current || !link || link.target === "_blank" || e.metaKey || e.ctrlKey) return;
      e.preventDefault();
      e.stopPropagation();
      ask(() => link.click());
    };
    const unload = (e: BeforeUnloadEvent) => {
      if (!passing.current) e.preventDefault();
    };
    document.addEventListener("click", click, true);
    window.addEventListener("beforeunload", unload);
    return () => {
      document.removeEventListener("click", click, true);
      window.removeEventListener("beforeunload", unload);
    };
  }, [dirty]);
  useEffect(() => {
    const back = () => {
      if (passing.current || !armed.current) return;
      if (dirty) {
        window.history.pushState(null, "");
        setPending(() => () => window.history.back());
      } else {
        armed.current = false;
        window.history.back(); // 直した所を元に戻したあと。足した履歴の分も続けて戻る
      }
    };
    window.addEventListener("popstate", back);
    return () => window.removeEventListener("popstate", back);
  }, [dirty]);

  /** 確かめずに離れる。足した履歴を片付けてから fn */
  const leave = (fn: () => void) => {
    passing.current = true;
    if (!armed.current) return fn();
    armed.current = false;
    window.addEventListener("popstate", () => fn(), { once: true });
    window.history.back();
  };
  /** 書きかけなら確かめ、そうでなければ離れる */
  const ask = (fn: () => void) => (dirty ? setPending(() => fn) : leave(fn));
  const dialog = (
    <Sheet title={saving ? "まだ保存が終わっていません" : "まだ保存していません"} open={pending !== null} onClose={() => setPending(null)}>
      <p className="text-sm text-muted-foreground">このまま離れると、書いた内容が消えることがあります。</p>
      <Button type="button" className="mt-3 w-full" onClick={() => setPending(null)}>編集を続ける</Button>
      <Button type="button" variant="danger" className="mt-1 w-full" onClick={() => { setPending(null); if (pending) leave(pending); }}>保存しないで離れる</Button>
    </Sheet>
  );
  return { ask, leave, dialog };
}
