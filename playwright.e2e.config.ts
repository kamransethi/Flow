import { defineConfig } from "@playwright/test";
import path from "path";

const RECORD =
  process.env.RECORD_DOCS === "true" ||
  process.env.npm_lifecycle_event === "test:e2e:record";

export default defineConfig({
  testDir: path.join(__dirname, "src/__tests__/e2e"),
  testMatch: "**/*.spec.ts",
  timeout: RECORD ? 120_000 : 60_000,
  retries: 0,
  fullyParallel: false,
  workers: 1,
  use: {
    video: RECORD
      ? { mode: "on", size: { width: 1440, height: 900 } }
      : { mode: "off" },
    screenshot: "only-on-failure",
  },
  outputDir: "test-output/e2e/results",
  reporter: [
    ["list"],
    ["html", { outputFolder: "test-output/e2e/report", open: "never" }],
  ],
});
