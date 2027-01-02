import type { StampInput } from "./types";

// 健康のひな形(spec §2.4)。作る画面の一覧と、作るときに DB へ渡す中身の両方がこれ。
export const HEALTH_TARGET = 150;
export const HEALTH_STAMPS: readonly StampInput[] = (
  [
    ["🚶", "ウォーキング", 5],
    ["💪", "筋トレ", 10],
    ["🏃", "ランニング", 15],
    ["🏋️", "筋トレ(がっつり)", 18],
    ["🔥", "ランニング(がっつり)", 22],
    ["🎽", "ジム", 25],
    ["🍪", "お菓子", -3],
    ["🌙", "夜食", -8],
    ["🍺", "飲酒", -15],
    ["🍜", "家系ラーメン", -20],
    ["🥴", "飲みすぎ", -100],
  ] as const
).map(([emoji, name, points]) => ({ emoji, name, points }));

/** スタンプの編集で選べる絵(正典のモック) */
export const EMOJI_CHOICES = ["🚶", "💪", "🏃", "🏋️", "🧘", "🚴", "🏊", "📚", "✏️", "🎹", "🛌", "🥗", "🍪", "🌙", "🍺", "🍜", "📱", "💸"];
