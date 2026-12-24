import { test, expect } from "@playwright/test";
import { launchVSCode, waitForEditor } from "./helpers/launch";
import { startRecordPhase, recordStep, RECORD } from "./helpers/record";

test.describe("GitHub Alerts", () => {
  test("NOTE and WARNING alerts are rendered", async () => {
    const session = await launchVSCode();
    try {
      const frame = await waitForEditor(session.window);
      const editor = frame.locator(".tiptap.ProseMirror");
      await expect(editor).toBeVisible({ timeout: 30000 });

      const noteAlert = editor
        .locator('[data-alert-type="NOTE"], .github-alert-note, .alert-note')
        .first();
      await expect(noteAlert).toBeVisible();

      const warningAlert = editor
        .locator(
          '[data-alert-type="WARNING"], .github-alert-warning, .alert-warning',
        )
        .first();
      await expect(warningAlert).toBeVisible();

      if (RECORD) {
        startRecordPhase("03-github-alerts");
        await recordStep(500);
        await noteAlert.scrollIntoViewIfNeeded();
        await recordStep(800);
        await warningAlert.scrollIntoViewIfNeeded();
        await recordStep(800);
      }
    } finally {
      await session.teardown("github-alerts");
    }
  });
});
