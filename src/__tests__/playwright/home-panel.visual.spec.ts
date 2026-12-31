import * as fs from "fs";
import * as path from "path";
import { test, expect } from "@playwright/test";
import {
  makeLeft,
  makeSetup,
  makeSnapshot,
  makeWorkspace,
  makeZeroFrontmatterPipeline,
} from "../webview/home-panel/homeFixtures";
import { hasBaselines, NO_BASELINES_REASON } from "./visualBaselines";

/**
 * @visual — Flow Home stewardship cockpit (Spec 267): light/dark at 240px,
 * 320px and 480px for the default fixture and the zero-frontmatter fixture.
 * Prerequisite: `npm run build:debug && npm run build:playwright-harness`.
 */
const CASES = [
  { width: 240, height: 900, theme: "light", fixture: "default" },
  { width: 240, height: 900, theme: "dark", fixture: "default" },
  { width: 320, height: 900, theme: "light", fixture: "default" },
  { width: 320, height: 900, theme: "dark", fixture: "default" },
  { width: 480, height: 900, theme: "light", fixture: "default" },
  { width: 480, height: 900, theme: "dark", fixture: "default" },
  { width: 240, height: 900, theme: "light", fixture: "zero" },
  { width: 240, height: 900, theme: "dark", fixture: "zero" },
  { width: 320, height: 900, theme: "light", fixture: "zero" },
  { width: 320, height: 900, theme: "dark", fixture: "zero" },
  { width: 480, height: 900, theme: "light", fixture: "zero" },
  { width: 480, height: 900, theme: "dark", fixture: "zero" },
] as const;

for (const { width, height, theme, fixture } of CASES) {
  test(`@visual flow home cockpit ${fixture} ${width}px (${theme})`, async ({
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
        snapshot:
          fixture === "zero"
            ? makeSnapshot({
                workspace: makeWorkspace(),
                setup: makeSetup(),
                left: makeLeft({
                  inbox: [],
                  inboxTotal: 0,
                  pipeline: makeZeroFrontmatterPipeline(),
                  badge: 0,
                  badgeTooltip: undefined,
                }),
              })
            : makeSnapshot({
                workspace: makeWorkspace(),
                setup: makeSetup(),
              }),
      },
    );
    await expect(page.locator(".home-brand")).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    await page.mouse.move(0, 0);
    const evidenceDir = process.env.FLOW_EVIDENCE_DIR;
    if (evidenceDir) {
      fs.mkdirSync(evidenceDir, { recursive: true });
      await page.screenshot({
        path: path.join(evidenceDir, `${fixture}-${width}-${theme}.png`),
        fullPage: true,
      });
    }
    await expect(page).toHaveScreenshot(
      `home-left-${fixture}-${width}-${theme}.png`,
      { maxDiffPixelRatio: 0.01 },
    );
  });
}
