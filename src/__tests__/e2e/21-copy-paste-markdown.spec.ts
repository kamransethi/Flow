import { test, expect, type ElectronApplication } from "@playwright/test";
import { launchVSCode, waitForEditor, MOD } from "./helpers/launch";
import { startRecordPhase, recordStep, RECORD } from "./helpers/record";

/**
 * Put text on the system clipboard from Electron's main process. The webview's
 * navigator.clipboard.writeText throws "Document is not focused" whenever the
 * test window is not the focused app (any other window in front), which made
 * the paste tests fail before reaching any paste code.
 */
async function seedClipboard(
  app: ElectronApplication,
  text: string,
): Promise<void> {
  await app.evaluate(
    ({ clipboard }, value) => clipboard.writeText(value),
    text,
  );
}

/** Clipboard contents, polled until non-empty or matching (no fixed sleeps). */
async function clipboardContains(
  frame: {
    evaluate: <T>(fn: () => Promise<T>) => Promise<T>;
  },
  expected: string,
): Promise<void> {
  await expect
    .poll(
      () =>
        frame.evaluate(() => navigator.clipboard.readText()).catch(() => ""),
      { timeout: 10_000, intervals: [100, 200, 500] },
    )
    .toContain(expected);
}

/**
 * End-to-end coverage for "Copy as markdown" / "Paste as markdown", run
 * against a real VS Code Extension Development Host (not a mock/harness) —
 * see harness/docs/TESTING.md § The Testing Contract: automated tests should not be the only
 * signal for UI-only wiring, but this gets as close to the real thing as
 * automation can.
 */

test.describe("Copy/Paste as Markdown", () => {
  test("@smoke Copy as markdown puts real GFM syntax on the clipboard", async () => {
    const session = await launchVSCode();
    try {
      const frame = await waitForEditor(session.window);
      const editor = frame.locator(".tiptap.ProseMirror");
      await expect(editor).toBeVisible({ timeout: 30000 });

      // Select the whole document (includes the heading, the GFM table, and
      // a table cell whose row is rendered via the §§/<br> internal
      // sentinel path — exercising the sanitization fix as well).
      await editor.click();
      await session.window.keyboard.press(`${MOD}+a`);
      await editor.click({ button: "right" });

      const copyItem = frame.getByText("Copy as Markdown", { exact: true });
      await expect(copyItem).toBeVisible({ timeout: 5000 });

      if (RECORD) {
        startRecordPhase("21-copy-paste-markdown");
        await recordStep(500);
        await session.screenshot("copy-as-markdown-menu-open");
      }

      await copyItem.click();

      // Poll until the async clipboard write lands (a fixed sleep flaked under gate load).
      await clipboardContains(frame, "# Sample Document");
      const clipboardText = await frame.evaluate(() =>
        navigator.clipboard.readText(),
      );

      expect(clipboardText).toContain("# Sample Document");
      expect(clipboardText).toContain("| Name");
      expect(clipboardText).toContain("Status");
      expect(clipboardText).toContain("Priority");
      // Regression guard: the internal §§ block-joiner sentinel must never
      // leak into copied markdown (see markdownSerialization.ts sanitizer).
      expect(clipboardText).not.toContain("§§");
    } finally {
      await session.teardown("copy-as-markdown");
    }
  });

  test("@smoke Paste as markdown inserts real nodes, not literal markdown text", async () => {
    const session = await launchVSCode();
    try {
      const frame = await waitForEditor(session.window);
      const editor = frame.locator(".tiptap.ProseMirror");
      await expect(editor).toBeVisible({ timeout: 30000 });

      // Seed the clipboard with markdown text, then move the caret to the
      // very end of the document before pasting.
      await seedClipboard(
        session.app,
        "# Injected Heading\n\nSome *injected* text.",
      );

      await editor.click();
      await session.window.keyboard.press("Control+End");
      await editor.click({ button: "right" });

      const pasteItem = frame.getByText("Paste as Markdown", { exact: true });
      await expect(pasteItem).toBeVisible({ timeout: 5000 });

      if (RECORD) {
        await recordStep(500);
        await session.screenshot("paste-as-markdown-menu-open");
      }

      await pasteItem.click();

      // A real heading node must appear — not the literal "# Injected
      // Heading" text (which would mean the paste inserted raw markdown
      // syntax instead of parsing it).
      await expect(
        editor.locator("h1", { hasText: "Injected Heading" }),
      ).toBeVisible({ timeout: 15000 });
      await expect(editor.locator("em", { hasText: "injected" })).toBeVisible({
        timeout: 15000,
      });
      await expect(editor).not.toContainText("# Injected Heading");
    } finally {
      await session.teardown("paste-as-markdown");
    }
  });

  test("Cmd+Shift+C copies markdown via keyboard shortcut", async () => {
    const session = await launchVSCode();
    try {
      const frame = await waitForEditor(session.window);
      const editor = frame.locator(".tiptap.ProseMirror");
      await expect(editor).toBeVisible({ timeout: 30000 });

      await editor.click();
      await session.window.keyboard.press(`${MOD}+a`);
      await session.window.keyboard.press(`${MOD}+Shift+C`);

      await clipboardContains(frame, "# Sample Document");
    } finally {
      await session.teardown("copy-as-markdown-shortcut");
    }
  });

  test("Cmd+Shift+Alt+V pastes markdown via keyboard shortcut", async () => {
    const session = await launchVSCode();
    try {
      const frame = await waitForEditor(session.window);
      const editor = frame.locator(".tiptap.ProseMirror");
      await expect(editor).toBeVisible({ timeout: 30000 });

      await seedClipboard(session.app, "## Shortcut Heading");

      await editor.click();
      await session.window.keyboard.press("Control+End");
      await session.window.keyboard.press(`${MOD}+Shift+Alt+V`);

      await expect(
        editor.locator("h2", { hasText: "Shortcut Heading" }),
      ).toBeVisible({ timeout: 15000 });
    } finally {
      await session.teardown("paste-as-markdown-shortcut");
    }
  });
});
