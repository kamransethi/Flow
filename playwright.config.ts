import { defineConfig, devices } from "@playwright/test";
import path from "path";

// Detect system Chrome installation
function getChromeExecutablePath(): string | undefined {
  const platform = process.platform;

  if (platform === "darwin") {
    // macOS
    return "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
  } else if (platform === "win32") {
    // Windows
    return "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
  } else if (platform === "linux") {
    // Linux
    return "/usr/bin/google-chrome";
  }

  return undefined;
}

// A worktree run reuses whatever already serves the default port (often the
// main checkout's stale harness). Set FLOW_PW_PORT to serve this checkout's own.
const PORT = process.env.FLOW_PW_PORT ?? "4321";
const BASE_URL = `http://localhost:${PORT}`;

export default defineConfig({
  testDir: path.join(__dirname, "src/__tests__/playwright"),
  testMatch: "**/*.spec.ts",
  timeout: 30_000,
  retries: process.env.CI ? 1 : 0,
  fullyParallel: false,
  workers: 1,
  use: {
    headless: true,
    baseURL: BASE_URL,
  },
  webServer: {
    command: `npx serve src/__tests__/playwright/harness -p ${PORT} --no-port-switching`,
    url: BASE_URL,
    reuseExistingServer: !process.env.CI,
    // `serve` is a devDependency, so this resolves locally; the headroom covers a loaded machine.
    timeout: 60_000,
  },
  projects: [
    {
      name: "chromium",
      use: {
        ...devices["Desktop Chrome"],
        headless: true,
        baseURL: BASE_URL,
        // Use system Chrome instead of Playwright's bundled version
        launchOptions: {
          executablePath: getChromeExecutablePath(),
        },
      },
    },
  ],
  outputDir: "test-output/playwright/results",
  reporter: [
    ["list"],
    ["html", { outputFolder: "test-output/playwright/report", open: "never" }],
  ],
});
