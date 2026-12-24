import { test, expect } from "@playwright/test";
import { launchVSCode, waitForEditor } from "./helpers/launch";

/**
 * Verifies the "Selection Toolbar (Beta)" setting
 * (`flow.showSelectionToolbar`) actually shows/hides the
 * floating formatting bar (`.floating-formatting-bar`) on text selection.
 * This needs the real Extension Development Host: the toggle is delivered
 * to the webview via postMessage from `MarkdownEditorProvider`, which the
 * browser harness (Layer 2) cannot exercise.
 */
test.describe("Selection Toolbar", () => {
  test("stays hidden on selection when the setting is off", async () => {
    const session = await launchVSCode("sample.md", {
      "flow.showSelectionToolbar": false,
    });
    try {
      const frame = await waitForEditor(session.window);
      const editor = frame.locator(".tiptap.ProseMirror");
      await expect(editor).toBeVisible({ timeout: 30000 });

      await editor.click();
      await session.window.keyboard.press("Control+End");
      await session.window.keyboard.type("Selection toolbar off test");
      await session.window.keyboard.press("Shift+Home");

      const floatingBar = frame.locator(".floating-formatting-bar");
      // Give the BubbleMenu plugin's updateDelay (100ms) time to run.
      await session.window.waitForTimeout(500);
      await expect(floatingBar).not.toBeVisible();
    } finally {
      await session.teardown("selection-toolbar-off");
    }
  });

  test("appears on text selection by default", async () => {
    const session = await launchVSCode();
    try {
      const frame = await waitForEditor(session.window);
      const editor = frame.locator(".tiptap.ProseMirror");
      await expect(editor).toBeVisible({ timeout: 30000 });

      const floatingBar = frame.locator(".floating-formatting-bar");
      await expect(floatingBar).not.toBeVisible();

      await editor.click();
      await session.window.keyboard.press("Control+End");
      await session.window.keyboard.type("Selection toolbar on test");
      await session.window.keyboard.press("Shift+Home");

      await expect(floatingBar).toBeVisible({ timeout: 5000 });

      // The text bar is contextual: it must not carry the main toolbar's
      // insert groups or the aux controls (settings, theme, help).
      await expect(
        floatingBar.locator(
          "[title*='Settings' i], [aria-label*='Settings' i]",
        ),
      ).toHaveCount(0);
      await expect(
        floatingBar.locator("[title*='theme' i], [aria-label*='theme' i]"),
      ).toHaveCount(0);
      await expect(
        floatingBar.locator(
          "[title*='Insert table' i], [aria-label*='table' i]",
        ),
      ).toHaveCount(0);

      // Bold, applied from the floating bar, should affect the selection.
      await floatingBar.locator("button[aria-label='Bold']").click();
      await expect(
        editor.locator("strong", { hasText: "Selection toolbar on test" }),
      ).toBeVisible();

      // Collapsing the selection should hide the bar again.
      await editor.click();
      await session.window.keyboard.press("Control+End");
      await expect(floatingBar).not.toBeVisible({ timeout: 5000 });
    } finally {
      await session.teardown("selection-toolbar-on");
    }
  });
});
