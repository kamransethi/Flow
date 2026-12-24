import { test, expect, type ElectronApplication } from "@playwright/test";
import { launchVSCode, waitForEditor, MOD } from "./helpers/launch";

async function seedClipboard(
  app: ElectronApplication,
  text: string,
): Promise<void> {
  await app.evaluate(
    ({ clipboard }, value) => clipboard.writeText(value),
    text,
  );
}

/**
 * "Copy Path" / "Copy Relative Path" from the VS Code Explorer put plain text on
 * the clipboard. Pasting it into the editor inserts a link to the file, in real
 * VS Code, for both Cmd+V and the context-menu Paste.
 */
test.describe("Paste a copied file path as a link", () => {
  test("Cmd+V turns a relative path into a link", async () => {
    const session = await launchVSCode();
    try {
      const frame = await waitForEditor(session.window);
      const editor = frame.locator(".tiptap.ProseMirror");
      await expect(editor).toBeVisible({ timeout: 30000 });
      const link = editor.locator('a[href="./report.pdf"]');

      await seedClipboard(session.app, "report.pdf");
      await editor.click();
      await session.window.keyboard.press("Control+End");
      await session.window.keyboard.press(`${MOD}+v`);

      await expect(link).toHaveCount(1, { timeout: 10000 });
      await expect(link).toHaveText("Report (.pdf)");
    } finally {
      await session.teardown("paste-file-path-link-keyboard");
    }
  });

  test("context-menu Paste turns an absolute path into a link", async () => {
    const session = await launchVSCode();
    try {
      const frame = await waitForEditor(session.window);
      const editor = frame.locator(".tiptap.ProseMirror");
      await expect(editor).toBeVisible({ timeout: 30000 });

      await seedClipboard(session.app, `${session.workspaceDir}/report.pdf`);
      await editor.click();
      await session.window.keyboard.press("Control+End");
      await editor.click({ button: "right" });
      await frame.getByText("Paste", { exact: true }).first().click();

      const link = editor.locator('a[href="./report.pdf"]');
      await expect(link).toHaveCount(1, { timeout: 10000 });
      await expect(link).toHaveText("Report (.pdf)");
    } finally {
      await session.teardown("paste-file-path-link-menu");
    }
  });
});
