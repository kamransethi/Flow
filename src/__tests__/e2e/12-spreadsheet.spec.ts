import { test, expect, type Frame, type Page } from "@playwright/test";
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { launchVSCode, waitForEditor } from "./helpers/launch";
import { startRecordPhase, recordStep, RECORD } from "./helpers/record";

async function findSpreadsheetFrame(
  window: Page,
  timeoutMs = 20_000,
): Promise<Frame> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    for (const frame of window.frames()) {
      if (!frame.url().includes("vscode-webview")) continue;
      try {
        if (
          await frame.evaluate(() => !!document.querySelector("#ironcalc-root"))
        )
          return frame;
      } catch {
        // Frame is navigating or not ours; keep looking.
      }
    }
    await window.waitForTimeout(500);
  }
  throw new Error(`Spreadsheet editor did not render within ${timeoutMs}ms`);
}

test.describe("Spreadsheet", () => {
  test("editor loads cleanly", async () => {
    const session = await launchVSCode();
    try {
      const frame = await waitForEditor(session.window);
      const editor = frame.locator(".tiptap.ProseMirror");
      await expect(editor).toBeVisible({ timeout: 30000 });
      await expect(session.window).toHaveTitle(/sample\.md/);

      if (RECORD) {
        startRecordPhase("12-spreadsheet");
        await recordStep(500);
        await editor.click();
        await session.window.keyboard.press("Control+End");
        await session.window.keyboard.press("Enter");
        await session.window.keyboard.type("/spreadsheet");
        await recordStep(800);
        await session.window.keyboard.press("Escape");
      }
    } finally {
      await session.teardown("spreadsheet");
    }
  });

  test("standalone .xlsx edit dirties the tab, saves via Cmd/Ctrl+S and prompts on close", async () => {
    const session = await launchVSCode("sample.md");
    const file = path.join(session.workspaceDir, "sheet.xlsx");
    const original = fs.readFileSync(file);
    try {
      await session.window
        .getByRole("treeitem", { name: "sheet.xlsx" })
        .dblclick();
      const frame = await findSpreadsheetFrame(session.window);
      await expect(frame.locator("#ironcalc-root")).toBeVisible();
      await expect(
        frame.locator('[data-slot="actions"] .ui-button-primary'),
      ).toBeEnabled({ timeout: 20_000 });
      const grid = frame.locator("#ironcalc-root canvas").first();
      await grid.click({ position: { x: 80, y: 80 } });
      await session.window.keyboard.type("42");
      await session.window.keyboard.press("Enter");
      await expect
        .poll(() => session.window.locator(".tab.dirty").count(), {
          timeout: 10_000,
        })
        .toBeGreaterThan(0);
      await session.window.keyboard.press("ControlOrMeta+S");
      await expect(session.window.locator(".tab.dirty")).toHaveCount(0, {
        timeout: 10_000,
      });
      expect(fs.readFileSync(file).equals(original)).toBe(false);

      await grid.click({ position: { x: 80, y: 80 } });
      await session.window.keyboard.type("7");
      await session.window.keyboard.press("Enter");
      await expect
        .poll(() => session.window.locator(".tab.dirty").count(), {
          timeout: 10_000,
        })
        .toBeGreaterThan(0);
      await session.app.evaluate(({ dialog }) => {
        const store = globalThis as unknown as {
          __flowDialogs?: Array<{ message?: string; detail?: string }>;
        };
        store.__flowDialogs = [];
        const answer = (options: {
          message?: string;
          detail?: string;
          buttons?: string[];
        }) => {
          store.__flowDialogs!.push(options);
          const buttons = options.buttons ?? [];
          const dontSave = buttons.findIndex((b) => /don.t save/i.test(b));
          return {
            response: dontSave >= 0 ? dontSave : 0,
            checkboxChecked: false,
          };
        };
        dialog.showMessageBox = (async (...args: unknown[]) => {
          const options = (args.length > 1 ? args[1] : args[0]) as {
            message?: string;
            detail?: string;
            buttons?: string[];
          };
          return answer(options);
        }) as typeof dialog.showMessageBox;
        dialog.showMessageBoxSync = ((...args: unknown[]) => {
          const options = (args.length > 1 ? args[1] : args[0]) as {
            message?: string;
            detail?: string;
            buttons?: string[];
          };
          return answer(options).response;
        }) as typeof dialog.showMessageBoxSync;
      });
      await session.window
        .locator(".tabs-container .tab.active", { hasText: "sheet.xlsx" })
        .first()
        .click({ button: "right" });
      await session.window
        .locator(".monaco-menu .action-label", { hasText: /^Close$/ })
        .first()
        .click();
      await expect
        .poll(
          () =>
            session.app.evaluate(
              () =>
                (
                  globalThis as unknown as {
                    __flowDialogs?: Array<{
                      message?: string;
                      detail?: string;
                    }>;
                  }
                ).__flowDialogs?.length ?? 0,
            ),
          { timeout: 10_000 },
        )
        .toBeGreaterThan(0);
      const dialogs = await session.app.evaluate(
        () =>
          (
            globalThis as unknown as {
              __flowDialogs?: Array<{ message?: string; detail?: string }>;
            }
          ).__flowDialogs ?? [],
      );
      expect(JSON.stringify(dialogs)).toContain("sheet.xlsx");
      await expect(session.window.locator(".tab.dirty")).toHaveCount(0, {
        timeout: 10_000,
      });
    } finally {
      await session.teardown("spreadsheet-xlsx-dirty");
    }
  });

  test("standalone CSV containing </script> still loads the panel", async () => {
    const workspaceDir = fs.mkdtempSync(
      path.join(os.tmpdir(), "flow-csv-script-"),
    );
    const fixtures = path.join(__dirname, "fixtures");
    fs.copyFileSync(
      path.join(fixtures, "sample.md"),
      path.join(workspaceDir, "sample.md"),
    );
    fs.writeFileSync(
      path.join(workspaceDir, "hostile.csv"),
      'name,value\n"</script><script>alert(1)</script>",2\n',
    );
    const session = await launchVSCode("sample.md", {}, { workspaceDir });
    try {
      await session.window
        .getByRole("treeitem", { name: "hostile.csv" })
        .dblclick();
      const frame = await findSpreadsheetFrame(session.window);
      await expect(frame.locator("#ironcalc-root")).toBeVisible();
      await expect(session.window).toHaveTitle(/hostile\.csv/);
    } finally {
      await session.teardown("spreadsheet-csv-script");
      fs.rmSync(workspaceDir, { recursive: true, force: true });
    }
  });
});
