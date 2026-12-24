import { test, expect } from "@playwright/test";
import { launchVSCode, waitForEditor } from "./helpers/launch";

/**
 * Spec 139, acceptance 24: reach the toolbar, apply Bold, open the block menu
 * and leave the editor, with no pointer after the first click that focuses the
 * document. Alt+F10 here also proves the key reaches the webview inside VS Code.
 * Run: npm run test:e2e -- 32-keyboard-navigation
 */
test.describe("Keyboard navigation (spec 139)", () => {
  test("Alt+F10, Bold, block menu, Esc then Tab, with the keyboard only", async () => {
    const session = await launchVSCode("sample.md", {
      "flow.aiConnection": "disabled",
      "flow.llmVisionProvider": "Disabled",
    });
    try {
      const frame = await waitForEditor(session.window);
      const editor = frame.locator(".tiptap.ProseMirror");
      await expect(editor).toBeVisible({ timeout: 30000 });
      const key = session.window.keyboard;

      // Focus the document and select a word; this is the only pointer use.
      const paragraph = editor
        .locator("p", { hasText: "Right-clicking any table cell" })
        .first();
      await paragraph.click();
      await key.press("Home");
      await key.press("Shift+Control+ArrowRight");

      // Alt+F10 with a selection lands in the selection bar.
      const bar = frame.getByRole("toolbar", { name: "Selection formatting" });
      await expect(bar).toBeVisible();
      await key.press("Alt+F10");
      await expect(bar.locator(":focus")).toHaveCount(1);
      // The selection stays painted while focus is in the bar.
      expect(
        await frame.evaluate(() => window.getSelection()?.toString() ?? ""),
      ).not.toBe("");

      // Walk to Bold with the arrow keys and press it.
      const bold = bar.locator("[data-toolbar-item='format.bold']");
      for (let i = 0; i < 20; i++) {
        if (
          (await bold.evaluate((el) => el === document.activeElement)) === true
        )
          break;
        await key.press("ArrowRight");
      }
      await key.press("Enter");
      await expect(editor.locator("strong").first()).toBeVisible();

      // Esc returns to the document; Alt+F10 again then reaches the main toolbar.
      await key.press("Escape");
      await expect(editor).toBeFocused();
      await key.press("Alt+F10");
      const main = frame.getByRole("toolbar", { name: "Formatting" });
      await expect(main.locator(":focus")).toHaveCount(1);
      await key.press("Escape");
      await expect(editor).toBeFocused();

      // Mod+. opens the block menu for the block at the caret.
      await key.press("ControlOrMeta+.");
      await expect(frame.getByRole("menu")).toBeVisible();
      await key.press("Escape");
      await expect(frame.getByRole("menu")).toHaveCount(0);
      await expect(editor).toBeFocused();

      // Esc then Tab leaves the editor.
      await key.press("Escape");
      await key.press("Tab");
      await expect(editor).not.toBeFocused();
    } finally {
      await session.teardown("keyboard-navigation");
    }
  });
});
