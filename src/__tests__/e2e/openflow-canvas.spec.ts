import { test, expect, type Page } from "@playwright/test";
import * as fs from "fs";
import * as path from "path";
import { launchVSCode } from "./helpers/launch";

/**
 * Spec 174 P2: a .openflow.json file opens in the OpenFlowKit canvas custom
 * editor, in its own tab. With the canvas bundle built, a webview whose
 * document base is dist/ofk-canvas exists; without it the file falls back to
 * the text editor (R9) and the bundle assertion is skipped.
 */

const BUNDLE = path.resolve(__dirname, "../../../dist/ofk-canvas/index.html");
const REQUIRE_CANVAS = process.env.FLOW_REQUIRE_OFK_CANVAS === "1";

async function hasRenderedCanvas(window: Page): Promise<boolean> {
  for (const frame of window.frames()) {
    try {
      const base = await frame.evaluate(() => document.baseURI);
      if (!base.includes("ofk-canvas")) continue;
      return await frame.evaluate(
        () =>
          !!document.querySelector('[data-testid="v2-editor"]') &&
          !!document.querySelector('[data-testid="v2-canvas"] canvas') &&
          !document.querySelector('[role="alert"]') &&
          !document.querySelector('[data-testid="v2-webgl-off"]'),
      );
    } catch {
      // Navigating or not ours.
    }
  }
  return false;
}

test.describe("OpenFlowKit canvas editor", () => {
  test("@smoke opens a .openflow.json file in its own tab", async () => {
    if (REQUIRE_CANVAS) {
      expect(
        fs.existsSync(BUNDLE),
        "FLOW_REQUIRE_OFK_CANVAS=1 requires dist/ofk-canvas/index.html",
      ).toBe(true);
    }
    const session = await launchVSCode("sample.md");
    try {
      await session.window
        .locator(".explorer-folders-view .monaco-list-row", {
          hasText: "canvas.openflow.json",
        })
        .first()
        .click();
      // A single explorer click can leave both a preview tab and the
      // custom-editor tab for the same file; assert the first matching
      // tab instead of tripping Playwright strict mode on the pair.
      await expect(
        session.window
          .locator(".tab", { hasText: "canvas.openflow.json" })
          .first(),
      ).toBeVisible({ timeout: 30_000 });

      if (fs.existsSync(BUNDLE)) {
        await expect
          .poll(() => hasRenderedCanvas(session.window), {
            timeout: 30_000,
          })
          .toBe(true);
      }
    } finally {
      await session.teardown("openflow-canvas");
    }
  });
});
