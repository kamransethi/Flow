/**
 * E2E: a standalone .form file opens in the Form custom editor, a palette
 * edit dirties the tab, Cmd/Ctrl+S saves the schema and clears the dirty state.
 */
import { test, expect, type Frame, type Page } from "@playwright/test";
import * as fs from "fs";
import * as path from "path";
import { launchVSCode } from "./helpers/launch";

async function findFormFrame(window: Page, timeoutMs = 25_000): Promise<Frame> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    for (const frame of window.frames()) {
      if (!frame.url().includes("vscode-webview")) continue;
      try {
        if (
          await frame.evaluate(
            () => !!document.querySelector(".form-panel-root"),
          )
        )
          return frame;
      } catch {
        // Frame is navigating or not ours; keep looking.
      }
    }
    await window.waitForTimeout(400);
  }
  throw new Error(`Form editor did not render within ${timeoutMs}ms`);
}

test.describe("Form custom editor", () => {
  test("opens sample.form, adds a field, dirties the tab and saves via Cmd/Ctrl+S", async () => {
    const session = await launchVSCode();
    const file = path.join(session.workspaceDir, "sample.form");
    const original = fs.readFileSync(file, "utf8");
    try {
      await session.window
        .getByRole("treeitem", { name: "sample.form" })
        .dblclick();
      const frame = await findFormFrame(session.window);
      await expect(frame.locator(".form-panel-root")).toContainText("Form");
      await expect(
        frame.locator("#form-canvas .fjs-editor-container"),
      ).toBeVisible({ timeout: 20_000 });
      const field = frame
        .locator('.fjs-palette-field[data-field-type="textfield"]')
        .first();
      await expect(field).toBeVisible({ timeout: 20_000 });
      await field.focus();
      await session.window.keyboard.press("Enter");

      await expect
        .poll(() => session.window.locator(".tab.dirty").count(), {
          timeout: 10_000,
        })
        .toBeGreaterThan(0);
      await session.window.keyboard.press("ControlOrMeta+S");
      await expect(session.window.locator(".tab.dirty")).toHaveCount(0, {
        timeout: 10_000,
      });
      const saved = JSON.parse(fs.readFileSync(file, "utf8")) as {
        components: unknown[];
      };
      const before = JSON.parse(original) as { components: unknown[] };
      expect(saved.components.length).toBe(before.components.length + 1);
    } finally {
      await session.teardown("form");
    }
  });
});
