import path from "node:path";
import { defineConfig } from "@playwright/test";
import base from "./playwright.config";

// 評価役が書く使い捨ての台本を動かす。台本と出力は、git に入らない e2e-artifacts/evaluation/ に置く。
// 前提は E2E と同じ(ローカルの Supabase と、ビルド済みの out/)。
export default defineConfig(base, {
  testDir: "./e2e-artifacts/evaluation",
  outputDir: "./e2e-artifacts/evaluation-results",
  globalSetup: path.resolve(__dirname, "e2e/global-setup.ts"),
});
