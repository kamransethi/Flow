/**
 * E2E: a standalone .dmn file opens in the DMN custom editor, an edit dirties
 * the tab, Cmd/Ctrl+S saves the DMN XML and clears the dirty state.
 */
import { test, expect, type Frame, type Page } from "@playwright/test";
import * as fs from "fs";
import * as path from "path";
import { launchVSCode } from "./helpers/launch";

async function findDmnFrame(window: Page, timeoutMs = 25_000): Promise<Frame> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    for (const frame of window.frames()) {
      if (!frame.url().includes("vscode-webview")) continue;
      try {
        if (
          await frame.evaluate(
            () => !!document.querySelector(".dmn-panel-root"),
          )
        )
          return frame;
      } catch {
        // Frame is navigating or not ours; keep looking.
      }
    }
    await window.waitForTimeout(400);
  }
  throw new Error(`DMN editor did not render within ${timeoutMs}ms`);
}

test.describe("DMN custom editor", () => {
  test("opens sample.dmn, edits a decision table cell, dirties the tab and saves via Cmd/Ctrl+S", async () => {
    const session = await launchVSCode();
    const file = path.join(session.workspaceDir, "sample.dmn");
    const original = fs.readFileSync(file, "utf8");
    try {
      await session.window
        .getByRole("treeitem", { name: "sample.dmn" })
        .dblclick();
      const frame = await findDmnFrame(session.window);
      await expect(frame.locator(".dmn-panel-root")).toContainText(
        "DMN decision",
      );
      await expect(frame.locator("#dmn-canvas .djs-element")).not.toHaveCount(
        0,
        { timeout: 20_000 },
      );

      await frame
        .locator('[role="tablist"][aria-label="DMN view"] [role="tab"]')
        .filter({ hasText: "Decision table" })
        .click();
      const cell = frame.locator(
        '.cell.input-cell[data-element-id="UnaryTests_1"]',
      );
      await expect(cell).toContainText("< 100", { timeout: 15_000 });
      await cell.locator('[role="textbox"]').first().click();
      await session.window.keyboard.press("ControlOrMeta+A");
      await session.window.keyboard.type("< 50");
      await session.window.keyboard.press("Tab");

      await expect
        .poll(() => session.window.locator(".tab.dirty").count(), {
          timeout: 10_000,
        })
        .toBeGreaterThan(0);
      await session.window.keyboard.press("ControlOrMeta+S");
      await expect(session.window.locator(".tab.dirty")).toHaveCount(0, {
        timeout: 10_000,
      });
      const saved = fs.readFileSync(file, "utf8");
      expect(saved).not.toBe(original);
      expect(saved).toContain("&lt; 50");
    } finally {
      await session.teardown("dmn");
    }
  });
});
