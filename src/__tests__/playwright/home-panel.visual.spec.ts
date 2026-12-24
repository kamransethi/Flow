import { test, expect } from "@playwright/test";
import {
  makeSetup,
  makeSkills,
  makeSnapshot,
  makeWorkspace,
} from "../webview/home-panel/homeFixtures";
import { hasBaselines, NO_BASELINES_REASON } from "./visualBaselines";

/**
 * @visual — Flow Home sidebar (spec 160): Note, Workspace and Setup in Flow
 * dark, and Note in Flow light, at a typical 320px sidebar width.
 * Prerequisite: `npm run build:debug && npm run build:playwright-harness`.
 */
const CASES = [
  { tab: "note", theme: "dark" },
  { tab: "workspace", theme: "dark" },
  { tab: "skills", theme: "dark" },
  { tab: "setup", theme: "dark" },
  { tab: "note", theme: "light" },
] as const;

for (const { tab, theme } of CASES) {
  test(`@visual flow home ${tab} (${theme})`, async ({ page }) => {
    test.skip(
      !hasBaselines(__filename) &&
        !["all", "changed"].includes(test.info().config.updateSnapshots),
      NO_BASELINES_REASON,
    );
    await page.setViewportSize({ width: 320, height: 720 });
    await page.goto("/home-panel.html");
    await page.waitForFunction(() =>
      (
        window as unknown as { __posted: Array<{ type: string }> }
      ).__posted.some((m) => m.type === "homeReady"),
    );
    // The host's theme broadcast (FLOW_THEME_UPDATE). The static server drops
    // query strings, so the harness cannot read ?theme.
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
          tab,
          workspace: makeWorkspace(),
          skills: makeSkills(),
          setup: makeSetup(),
        }),
      },
    );
    await expect(page.getByRole("tab", { selected: true })).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    await page.mouse.move(0, 0);
    await expect(page).toHaveScreenshot(`home-panel-${tab}-${theme}.png`, {
      maxDiffPixelRatio: 0.01,
    });
  });
}
