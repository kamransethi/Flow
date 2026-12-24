import { test, expect } from "@playwright/test";
import { launchVSCode, waitForEditor } from "./helpers/launch";
import { startRecordPhase, recordStep, RECORD } from "./helpers/record";

test.describe("Draw.io", () => {
  test("editor loads without crash", async () => {
    const session = await launchVSCode();
    try {
      const frame = await waitForEditor(session.window);
      const editor = frame.locator(".tiptap.ProseMirror");
      await expect(editor).toBeVisible({ timeout: 30000 });
      await expect(session.window).toHaveTitle(/sample\.md/);

      if (RECORD) {
        startRecordPhase("11-drawio");
        await recordStep(500);
        await editor.scrollIntoViewIfNeeded();
        await recordStep(800);
      }
    } finally {
      await session.teardown("drawio");
    }
  });
});
