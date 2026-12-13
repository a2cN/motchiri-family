import { defineConfig } from "@playwright/test";
import base from "./playwright.config";

// 共通の検査の自己テストだけを動かす。DB もビルドも要らない。npm run e2e でも同じ spec が動く。
// defineConfig の上書きでは webServer が消えないので、base から外してから作る。
// eslint-disable-next-line @typescript-eslint/no-unused-vars
const { webServer, globalSetup, ...rest } = base;
export default defineConfig({ ...rest, testDir: "./e2e/quality" });
