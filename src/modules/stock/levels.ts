import type { StockLevel } from "./types";

export const LEVEL_SYMBOL: Record<StockLevel, string> = { full: "○", low: "△", out: "×" };
export const NEXT_LEVEL: Record<StockLevel, StockLevel> = { full: "low", low: "out", out: "full" };
export const LEVEL_WORD: Record<StockLevel, string> = { full: "ある", low: "少ない", out: "ない" };
