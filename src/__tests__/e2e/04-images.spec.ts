import { test, expect } from "@playwright/test";
import { launchVSCode, waitForEditor } from "./helpers/launch";
import { startRecordPhase, recordStep, RECORD } from "./helpers/record";

test.describe("Images", () => {
  test("editor loads cleanly with no images in doc", async () => {
    const session = await launchVSCode();
    try {
      const frame = await waitForEditor(session.window);
      const editor = frame.locator(".tiptap.ProseMirror");
      await expect(editor).toBeVisible({ timeout: 30000 });
      await expect(session.window).toHaveTitle(/sample\.md/);

      if (RECORD) {
        startRecordPhase("04-images");
        await recordStep(500);
        const insertBtn = frame.locator('button[title*="Insert" i]').first();
        if (await insertBtn.isVisible()) {
          await insertBtn.click();
          await recordStep(800);
          await session.window.keyboard.press("Escape");
        }
      }
    } finally {
      await session.teardown("images");
    }
  });
});
