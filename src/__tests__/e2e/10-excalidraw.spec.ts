import { test, expect } from "@playwright/test";
import { launchVSCode, waitForEditor } from "./helpers/launch";
import { startRecordPhase, recordStep, RECORD } from "./helpers/record";

test.describe("Excalidraw", () => {
  test("editor loads cleanly", async () => {
    const session = await launchVSCode();
    try {
      const frame = await waitForEditor(session.window);
      await expect(frame.locator(".tiptap.ProseMirror")).toBeVisible({
        timeout: 30000,
      });
      await expect(session.window).toHaveTitle(/sample\.md/);

      if (RECORD) {
        startRecordPhase("10-excalidraw");
        await recordStep(500);
        const insertBtn = frame.locator('button[title*="Insert" i]').first();
        if (await insertBtn.isVisible()) {
          await insertBtn.click();
          await recordStep(800);
          await session.window.keyboard.press("Escape");
        }
      }
    } finally {
      await session.teardown("excalidraw");
    }
  });
});
