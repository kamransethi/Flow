import { test, expect } from "@playwright/test";
import { launchVSCode, waitForEditor } from "./helpers/launch";
import { startRecordPhase, recordStep, RECORD } from "./helpers/record";

test.describe("Export", () => {
  test("editor loads cleanly", async () => {
    const session = await launchVSCode();
    try {
      const frame = await waitForEditor(session.window);
      await expect(frame.locator(".tiptap.ProseMirror")).toBeVisible({
        timeout: 30000,
      });
      await expect(session.window).toHaveTitle(/sample\.md/);

      if (RECORD) {
        startRecordPhase("13-export");
        await recordStep(500);
        const moreBtn = frame
          .locator('button[title*="more" i], [data-toolbar-overflow]')
          .first();
        if (await moreBtn.isVisible()) {
          await moreBtn.click();
          await recordStep(800);
          await session.window.keyboard.press("Escape");
        }
      }
    } finally {
      await session.teardown("export");
    }
  });
});
