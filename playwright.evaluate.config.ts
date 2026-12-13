import path from "node:path";
import { defineConfig } from "@playwright/test";
import base from "./playwright.config";

// 評価役が書く使い捨ての台本を動かす。台本と出力は、git に入らない e2e-artifacts/evaluation/ に置く。
// 前提は E2E と同じ(ローカルの Supabase と、ビルド済みの out/)。
// Playwright は実行のたびに出力先を消すので、回(EVAL_RUN)ごとに出力先を分ける。
export default defineConfig(base, {
  testDir: "./e2e-artifacts/evaluation",
  outputDir: `./e2e-artifacts/evaluation-results/${process.env.EVAL_RUN ?? "default"}`,
  globalSetup: path.resolve(__dirname, "e2e/global-setup.ts"),
});
