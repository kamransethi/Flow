import { test, expect } from "@playwright/test";
import { launchVSCode, waitForEditor } from "./helpers/launch";
import { startRecordPhase, recordStep, RECORD } from "./helpers/record";

test.describe("GitHub Integration", () => {
  test("editor loads and window is responsive", async () => {
    const session = await launchVSCode();
    try {
      const { window } = session;
      const frame = await waitForEditor(window);
      await expect(frame.locator(".tiptap.ProseMirror")).toBeVisible({
        timeout: 30000,
      });
      await expect(window).toHaveTitle(/sample\.md/);

      if (RECORD) {
        startRecordPhase("08-github-integration");
        await recordStep(500);
        const tocIcon = window
          .locator('[title*="Flow" i], [aria-label*="Flow" i]')
          .first();
        if (await tocIcon.isVisible()) {
          await tocIcon.click();
          await recordStep(1000);
        }
      }
    } finally {
      await session.teardown("github-integration");
    }
  });
});
