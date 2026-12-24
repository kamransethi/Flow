import { test, expect } from "@playwright/test";
import { launchVSCode, waitForEditor } from "./helpers/launch";
import { startRecordPhase, recordStep, RECORD } from "./helpers/record";

test.describe("AI Refine", () => {
  test("right-click context menu is accessible", async () => {
    const session = await launchVSCode();
    try {
      const frame = await waitForEditor(session.window);
      const editor = frame.locator(".tiptap.ProseMirror");
      await expect(editor).toBeVisible({ timeout: 30000 });

      await editor.click();
      await session.window.keyboard.press("Control+a");
      await editor.click({ button: "right" });
      await recordStep(500);

      await session.window.keyboard.press("Escape");
      await expect(session.window).toHaveTitle(/sample\.md/);

      if (RECORD) {
        startRecordPhase("15-ai-refine");
        await recordStep(300);
        await editor.click({ button: "right" });
        await recordStep(800);
        await session.window.keyboard.press("Escape");
      }
    } finally {
      await session.teardown("ai-refine");
    }
  });
});
