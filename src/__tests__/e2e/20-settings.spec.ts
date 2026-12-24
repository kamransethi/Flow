import { test, expect } from "@playwright/test";
import { launchVSCode, waitForEditor } from "./helpers/launch";
import { startRecordPhase, recordStep, RECORD } from "./helpers/record";

test.describe("Settings", () => {
  test("editor loads cleanly", async () => {
    const session = await launchVSCode();
    try {
      const frame = await waitForEditor(session.window);
      await expect(frame.locator(".tiptap.ProseMirror")).toBeVisible({
        timeout: 30000,
      });
      await expect(session.window).toHaveTitle(/sample\.md/);

      if (RECORD) {
        startRecordPhase("20-settings");
        await recordStep(500);
        const moreBtn = frame
          .locator('[data-toolbar-overflow], button[title*="more" i]')
          .first();
        if (await moreBtn.isVisible()) {
          await moreBtn.click();
          await recordStep(800);
          await session.window.keyboard.press("Escape");
        }
      }
    } finally {
      await session.teardown("settings");
    }
  });
});
