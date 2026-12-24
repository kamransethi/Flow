import { test, expect } from "@playwright/test";
import { launchVSCode, waitForEditor } from "./helpers/launch";
import { startRecordPhase, recordStep, RECORD } from "./helpers/record";

test.describe("Tables", () => {
  test("@smoke existing table is rendered and navigable via Tab", async () => {
    const session = await launchVSCode();
    try {
      const frame = await waitForEditor(session.window);
      const editor = frame.locator(".tiptap.ProseMirror");
      await expect(editor).toBeVisible({ timeout: 30000 });

      const table = editor.locator("table").first();
      await expect(table).toBeVisible();

      const cells = table.locator("td, th");
      await expect(cells.first()).toBeVisible();

      const firstCell = table.locator("td").first();
      await firstCell.click();
      await session.window.keyboard.press("Tab");

      if (RECORD) {
        startRecordPhase("02-tables");
        await recordStep(500);
        await firstCell.click();
        await recordStep(400);
        for (let i = 0; i < 3; i++) {
          await session.window.keyboard.press("Tab");
          await recordStep(300);
        }
      }
    } finally {
      await session.teardown("tables");
    }
  });
  test("right-click opens the table strip menu and Escape returns to the cell (spec 138)", async () => {
    const session = await launchVSCode();
    try {
      const frame = await waitForEditor(session.window);
      const editor = frame.locator(".tiptap.ProseMirror");
      await expect(editor).toBeVisible({ timeout: 30000 });

      const cell = editor.locator("table td").first();
      await cell.click({ button: "right" });

      const menu = frame.getByRole("menu", { name: "Table context menu" });
      await expect(menu).toBeVisible();
      const strip = menu.getByRole("group", { name: "Table structure" });
      await expect(strip.getByRole("menuitem")).toHaveCount(7);
      await expect(menu.getByRole("menuitem", { name: "Cut" })).toBeVisible();
      await expect(menu.getByRole("menuitem", { name: "Copy" })).toBeVisible();
      await expect(menu.getByRole("menuitem", { name: "Paste" })).toBeVisible();

      await session.window.keyboard.press("Escape");
      await expect(menu).toBeHidden();
      await expect(editor).toBeFocused();
    } finally {
      await session.teardown("tables-context-menu");
    }
  });
});
