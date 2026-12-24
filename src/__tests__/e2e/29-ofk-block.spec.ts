import { test, expect } from "@playwright/test";
import { launchVSCode, waitForEditor } from "./helpers/launch";

/**
 * Spec 168 US1 in the real extension host: ```ofk fences render as diagram
 * cards through the host's OpenFlowKit engine, text included.
 */
test.describe("OpenFlowKit blocks", () => {
  test("ofk fences render as cards with the engine's SVG", async () => {
    const session = await launchVSCode("ofk-blocks.md");
    try {
      const frame = await waitForEditor(session.window);
      const editor = frame.locator(".tiptap.ProseMirror");
      await expect(editor).toBeVisible({ timeout: 30000 });

      const cards = editor.locator(".ofk-split-wrapper");
      await expect(cards).toHaveCount(3, { timeout: 20000 });

      const first = cards.nth(0).locator(".ofk-render-block svg");
      await expect(first).toBeVisible({ timeout: 20000 });
      await expect(first.locator("text").first()).toBeAttached();

      const arch = cards.nth(1).locator(".ofk-render-block svg");
      await expect(arch).toBeVisible({ timeout: 20000 });
      await expect(cards.nth(1).locator("select").first()).toBeVisible();
    } finally {
      await session.teardown("ofk-block");
    }
  });
});
