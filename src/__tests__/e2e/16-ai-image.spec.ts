import { test, expect } from "@playwright/test";
import { launchVSCode, waitForEditor } from "./helpers/launch";
import { startRecordPhase, recordStep, RECORD } from "./helpers/record";

test.describe("Image AI", () => {
  test("editor loads cleanly", async () => {
    const session = await launchVSCode();
    try {
      const frame = await waitForEditor(session.window);
      await expect(frame.locator(".tiptap.ProseMirror")).toBeVisible({
        timeout: 30000,
      });
      await expect(session.window).toHaveTitle(/sample\.md/);

      if (RECORD) {
        startRecordPhase("16-ai-image");
        await recordStep(500);
      }
    } finally {
      await session.teardown("ai-image");
    }
  });
});
