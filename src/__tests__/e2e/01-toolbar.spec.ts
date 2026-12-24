import { test, expect, type Frame } from "@playwright/test";
import * as fs from "fs";
import * as path from "path";
import { launchVSCode, waitForEditor } from "./helpers/launch";
import { startRecordPhase, recordStep, RECORD } from "./helpers/record";

/**
 * Change user settings at runtime the way a user editing settings.json does:
 * VS Code watches the file and fires onDidChangeConfiguration, no reload.
 * The path matches launchVSCode's `--user-data-dir`.
 */
function writeUserSettings(
  workspaceDir: string,
  changes: Record<string, unknown>,
): void {
  const file = path.join(workspaceDir, ".vscode-user", "User", "settings.json");
  const current = JSON.parse(fs.readFileSync(file, "utf8")) as Record<
    string,
    unknown
  >;
  fs.writeFileSync(file, JSON.stringify({ ...current, ...changes }, null, 2));
}

/** A visible toolbar control (the hidden width probe carries no data-toolbar-item). */
const tool = (frame: Frame, id: string) =>
  frame.locator(`.formatting-toolbar [data-toolbar-item='${id}']`);

test.describe("Toolbar", () => {
  test("@smoke buttons and menus work from a click (spec 124)", async () => {
    // The launcher turns Ollama on for the AI specs; this one runs with AI off.
    const session = await launchVSCode("sample.md", {
      "flow.aiConnection": "disabled",
      "flow.llmVisionProvider": "Disabled",
    });
    try {
      const frame = await waitForEditor(session.window);
      const editor = frame.locator(".tiptap.ProseMirror");
      await expect(editor).toBeVisible({ timeout: 30000 });
      if (RECORD) startRecordPhase("01-toolbar");

      // Bold from the toolbar button, not the shortcut.
      const paragraph = editor
        .locator("p", { hasText: "Right-clicking any table cell" })
        .first();
      await paragraph.click({ clickCount: 3 });
      await tool(frame, "format.bold").click();
      await expect(
        editor.locator("strong", { hasText: "Right-clicking any table cell" }),
      ).toBeVisible();
      await recordStep(300);

      // The edit made the document dirty: Save is enabled; Save to Git always is.
      await expect(tool(frame, "save")).toBeEnabled();
      await expect(tool(frame, "export.git")).toBeEnabled();

      // Paragraph ▾ opens the text-style menu.
      await tool(frame, "paragraph").click();
      await expect(
        frame.getByRole("menuitemradio", { name: "Heading 1" }),
      ).toBeVisible();
      await session.window.keyboard.press("Escape");

      // ⋯ holds app actions only; Open as text and Copy link are buttons.
      await tool(frame, "more").click();
      await expect(
        frame.getByRole("menuitem", { name: /^Settings/ }),
      ).toBeVisible();
      await expect(
        frame.getByRole("menuitem", { name: /Open as text/ }),
      ).toHaveCount(0);
      await session.window.keyboard.press("Escape");
      // Narrower widths/fonts overflow the View tools into the ‹ menu.
      if ((await tool(frame, "file.openAsText").count()) === 0) {
        await frame.getByRole("button", { name: "More tools" }).click();
        await expect(
          frame.getByRole("menuitem", { name: /Open as text/ }),
        ).toBeVisible();
        await expect(
          frame.getByRole("menuitem", { name: /Copy link/ }),
        ).toBeVisible();
        await session.window.keyboard.press("Escape");
      } else {
        await expect(tool(frame, "file.openAsText")).toBeVisible();
        await expect(tool(frame, "file.copyLink")).toBeVisible();
      }

      // AI is off by default: no Ask AI on the toolbar.
      await expect(tool(frame, "askAi")).toHaveCount(0);
    } finally {
      await session.teardown("toolbar");
    }
  });

  test("shows Ask AI once a provider is chosen", async () => {
    // The launcher's default profile chooses Ollama.
    const session = await launchVSCode();
    try {
      const frame = await waitForEditor(session.window);
      await expect(frame.locator(".tiptap.ProseMirror")).toBeVisible({
        timeout: 30000,
      });
      await expect(tool(frame, "askAi")).toBeVisible();
    } finally {
      await session.teardown("toolbar-ai-on");
    }
  });

  test("Ask AI follows the provider setting while the editor is open (spec 124)", async () => {
    const session = await launchVSCode("sample.md", {
      "flow.aiConnection": "disabled",
      "flow.llmVisionProvider": "Disabled",
    });
    try {
      const frame = await waitForEditor(session.window);
      await expect(frame.locator(".tiptap.ProseMirror")).toBeVisible({
        timeout: 30000,
      });
      await expect(tool(frame, "askAi")).toHaveCount(0);
      // A marker on the webview's window: it survives only if nothing reloads.
      type Marked = Window & { flowE2eNoReload?: boolean };
      await frame.evaluate(() => {
        (window as Marked).flowE2eNoReload = true;
      });

      // Choose a provider: Ask AI appears in the same webview, no reload.
      writeUserSettings(session.workspaceDir, {
        "flow.aiConnection": "ollama",
      });
      await expect(tool(frame, "askAi")).toBeVisible({ timeout: 15000 });
      expect(
        await frame.evaluate(() => (window as Marked).flowE2eNoReload),
      ).toBe(true);

      // Back to Disabled: it disappears again.
      writeUserSettings(session.workspaceDir, {
        "flow.aiConnection": "disabled",
      });
      await expect(tool(frame, "askAi")).toHaveCount(0, { timeout: 15000 });
    } finally {
      await session.teardown("toolbar-ai-toggle");
    }
  });
});
