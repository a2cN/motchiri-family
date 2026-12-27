// 画面の明るさ(ADR 0016)。選択は端末ごと(localStorage)。<html data-theme> を "light" か "dark" にする。
export const THEME_CHOICES = [["auto", "自動"], ["light", "ライト"], ["dark", "ダーク"]] as const;
export type ThemeChoice = (typeof THEME_CHOICES)[number][0];
export const THEME_KEY = "motchiri.theme";
const CHANGED = "motchiri-theme";

/** 描画の前に <head> で走らせる(暗い設定で、白い画面が一瞬出ないように)。端末の設定と、選択の変更にも付いていく */
export const THEME_SCRIPT = `(function () {
  var media = matchMedia("(prefers-color-scheme: dark)");
  var picked = null;
  function apply() {
    var choice = picked;
    try { choice = choice || localStorage.getItem("${THEME_KEY}"); } catch (e) {}
    document.documentElement.dataset.theme = choice === "dark" || (choice !== "light" && media.matches) ? "dark" : "light";
  }
  apply();
  media.addEventListener("change", apply);
  addEventListener("${CHANGED}", function (e) { picked = e.detail; apply(); });
  addEventListener("storage", function () { picked = null; apply(); });
})();`;

let chosen: ThemeChoice | null = null; // 保存できない端末でも、開いている間は選んだ値を使う

export function readTheme(): ThemeChoice {
  if (chosen) return chosen;
  try {
    const v = localStorage.getItem(THEME_KEY);
    return v === "light" || v === "dark" ? v : "auto";
  } catch {
    return "auto";
  }
}

export function setTheme(choice: ThemeChoice) {
  chosen = choice;
  try {
    localStorage.setItem(THEME_KEY, choice);
  } catch {}
  window.dispatchEvent(new CustomEvent(CHANGED, { detail: choice }));
}

export function subscribeTheme(onChange: () => void) {
  const stored = () => {
    chosen = null;
    onChange();
  };
  window.addEventListener(CHANGED, onChange);
  window.addEventListener("storage", stored);
  return () => {
    window.removeEventListener(CHANGED, onChange);
    window.removeEventListener("storage", stored);
  };
}
