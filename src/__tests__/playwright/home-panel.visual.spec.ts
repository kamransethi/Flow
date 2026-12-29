import { test, expect } from "@playwright/test";
import {
  makeSetup,
  makeSnapshot,
  makeWorkspace,
} from "../webview/home-panel/homeFixtures";
import { hasBaselines, NO_BASELINES_REASON } from "./visualBaselines";

/**
 * @visual — Flow Home one-column left panel (spec 242): light/dark at 320px
 * and 240px, plus wide 480px.
 * Prerequisite: `npm run build:debug && npm run build:playwright-harness`.
 */
const CASES = [
  { width: 320, height: 720, theme: "dark" },
  { width: 320, height: 720, theme: "light" },
  { width: 240, height: 720, theme: "dark" },
  { width: 240, height: 720, theme: "light" },
  { width: 480, height: 900, theme: "dark" },
  { width: 480, height: 900, theme: "light" },
] as const;

for (const { width, height, theme } of CASES) {
  test(`@visual flow home left panel ${width}px (${theme})`, async ({
    page,
  }) => {
    test.skip(
      !hasBaselines(__filename) &&
        !["all", "changed"].includes(test.info().config.updateSnapshots),
      NO_BASELINES_REASON,
    );
    await page.setViewportSize({ width, height });
    await page.goto("/home-panel.html");
    await page.waitForFunction(() =>
      (
        window as unknown as { __posted: Array<{ type: string }> }
      ).__posted.some((m) => m.type === "homeReady"),
    );
    await page.evaluate(
      (t) =>
        window.dispatchEvent(
          new MessageEvent("message", {
            data: { type: "flow.themeUpdate", theme: t },
          }),
        ),
      theme,
    );
    await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
    await page.evaluate(
      (m) => window.dispatchEvent(new MessageEvent("message", { data: m })),
      {
        type: "homeSnapshot",
        snapshot: makeSnapshot({
          workspace: makeWorkspace(),
          setup: makeSetup(),
        }),
      },
    );
    await expect(page.locator(".home-brand")).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    await page.mouse.move(0, 0);
    await expect(page).toHaveScreenshot(`home-left-${width}-${theme}.png`, {
      maxDiffPixelRatio: 0.01,
    });
  });
}
