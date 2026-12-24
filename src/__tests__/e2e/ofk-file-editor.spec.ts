import { test, expect, type Frame, type Page } from "@playwright/test";
import * as fs from "fs";
import * as path from "path";
import { launchVSCode } from "./helpers/launch";

/**
 * Spec 168 US4: a .ofk file opens in the Flow OpenFlowKit editor. Typing in the
 * source makes the document dirty, Cmd/Ctrl+S writes it, and Revert File
 * restores the saved text (the TextDocument is the source of truth).
 */

async function findSourceFrame(
  window: Page,
  timeoutMs = 30_000,
): Promise<Frame> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    for (const frame of window.frames()) {
      try {
        if (await frame.locator(".ofk-file-source").count()) return frame;
      } catch {
        // Navigating or not ours.
      }
    }
    await window.waitForTimeout(400);
  }
  throw new Error("OFK file editor frame not found");
}

test.describe("OFK file editor", () => {
  test("edit makes the tab dirty, save writes the file, revert restores it", async () => {
    const session = await launchVSCode("sample.md");
    const file = path.join(session.workspaceDir, "flow-diagram.ofk");
    const original = fs.readFileSync(file, "utf8");
    try {
      await session.window
        .locator(".explorer-folders-view .monaco-list-row", {
          hasText: "flow-diagram.ofk",
        })
        .first()
        .click();
      const frame = await findSourceFrame(session.window);
      const source = frame.locator(".ofk-file-source");
      await expect(source).toHaveValue(original);

      await source.click();
      await source.press("ControlOrMeta+End");
      await source.pressSequentially("b -> c\n");
      await expect
        .poll(() => session.window.locator(".tab.dirty").count(), {
          timeout: 10_000,
        })
        .toBeGreaterThan(0);

      await session.window.keyboard.press("ControlOrMeta+S");
      await expect(session.window.locator(".tab.dirty")).toHaveCount(0, {
        timeout: 10_000,
      });
      expect(fs.readFileSync(file, "utf8")).toBe(`${original}b -> c\n`);

      // Edit again, then revert through the command palette.
      await source.click();
      await source.press("ControlOrMeta+End");
      await source.pressSequentially("c -> d\n");
      await expect
        .poll(() => session.window.locator(".tab.dirty").count())
        .toBeGreaterThan(0);
      const input = session.window.locator(".quick-input-widget input");
      for (let attempt = 0; attempt < 3; attempt++) {
        await session.window.locator(".tab.active").click();
        await session.window.keyboard.press("F1");
        if (await input.isVisible({ timeout: 1_500 }).catch(() => false)) {
          break;
        }
      }
      await expect(input).toBeVisible({ timeout: 5_000 });
      await input.fill(">Revert File");
      await session.window
        .locator(".quick-input-list .monaco-list-row", {
          hasText: "Revert File",
        })
        .first()
        .click();
      await expect(session.window.locator(".tab.dirty")).toHaveCount(0, {
        timeout: 10_000,
      });
      await expect(source).toHaveValue(`${original}b -> c\n`);
      expect(fs.readFileSync(file, "utf8")).toBe(`${original}b -> c\n`);
    } finally {
      await session.teardown("ofk-file-editor");
    }
  });
});
