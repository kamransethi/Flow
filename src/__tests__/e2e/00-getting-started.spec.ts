import { test, expect } from "@playwright/test";
import { launchVSCode, waitForEditor } from "./helpers/launch";
import { startRecordPhase, recordStep, RECORD } from "./helpers/record";

test.describe("Getting Started", () => {
  test("extension loads and opens custom editor", async () => {
    const session = await launchVSCode();
    try {
      const { window } = session;
      await expect(window).toHaveTitle(/sample\.md/);
      const editorFrame = await waitForEditor(window);
      await expect(editorFrame.locator(".tiptap.ProseMirror")).toBeVisible({
        timeout: 30000,
      });

      if (RECORD) {
        startRecordPhase("00-getting-started");
        await recordStep(1000);
        await session.screenshot("getting-started");
        await recordStep(500);
      }
    } finally {
      await session.teardown("getting-started");
    }
  });
});
