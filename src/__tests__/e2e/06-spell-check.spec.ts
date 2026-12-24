import { test, expect } from "@playwright/test";
import { launchVSCode, waitForEditor } from "./helpers/launch";
import { startRecordPhase, recordStep, RECORD } from "./helpers/record";

test.describe("Spell Check", () => {
  test("VS Code window and editor load cleanly", async () => {
    const session = await launchVSCode();
    try {
      const { window } = session;
      await expect(window).toHaveTitle(/sample\.md/);
      const frame = await waitForEditor(window);
      const editor = frame.locator(".tiptap.ProseMirror");
      await expect(editor).toBeVisible({ timeout: 30000 });

      if (RECORD) {
        startRecordPhase("06-spell-check");
        await recordStep(500);
        await editor.click();
        await window.keyboard.press("Control+End");
        await window.keyboard.type("\nspellng errror test");
        await recordStep(1000);
      }
    } finally {
      await session.teardown("spell-check");
    }
  });
});
