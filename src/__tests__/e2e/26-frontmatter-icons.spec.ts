/**
 * Spec 121 (frontmatter icons) — wiring only a real VS Code window can prove:
 * the properties-pane icon field opens the multi-set picker, a Phosphor pick
 * is saved to disk as an unquoted `icon: ph:acorn`, reopening renders it in
 * the meta-bar chip as an inline SVG, and "Remove icon" on the chip deletes
 * the `icon:` key from the saved file.
 */
import { test, expect, type Frame } from "@playwright/test";
import * as fs from "fs";
import * as path from "path";
import { launchVSCode, waitForEditor, MOD } from "./helpers/launch";

const FIXTURE = "frontmatter-icon.md";

function picker(frame: Frame) {
  return frame.getByRole("dialog", { name: "Choose an icon" });
}

function metaChip(frame: Frame) {
  return frame.locator(".editor-meta-bar .meta-fm-icon-btn");
}

test.describe("Frontmatter icons", () => {
  test("a Phosphor pick saves as icon: ph:acorn, renders after reopen, and Remove deletes the key", async () => {
    const session = await launchVSCode(FIXTURE);
    try {
      const { window, workspaceDir } = session;
      const filePath = path.join(workspaceDir, FIXTURE);
      let frame = await waitForEditor(window);
      const editor = frame.locator(".tiptap.ProseMirror");
      await expect(editor).toBeVisible({ timeout: 30000 });

      // Properties tab → icon field (currently the `rocket` codicon).
      await frame.locator('[role="tab"][data-tab="properties"]').click();
      const iconField = frame.locator(".prop-icon-btn");
      await expect(iconField.locator(".codicon-rocket")).toHaveCount(1);

      await iconField.click();
      const dialog = picker(frame);
      await expect(dialog).toBeVisible();
      await dialog
        .getByRole("searchbox", { name: "Search icons" })
        .fill("acorn");
      await dialog.getByRole("tab", { name: "Phosphor", exact: true }).click();
      await dialog
        .getByRole("gridcell", { name: "ph:acorn, Phosphor", exact: true })
        .click();
      await expect(dialog).toHaveCount(0);
      await expect(iconField.locator(".icon-svg svg")).toHaveCount(1);

      // Save through VS Code; the id is written unquoted.
      await editor.locator("p", { hasText: "Body paragraph" }).click();
      await window.keyboard.press(`${MOD}+s`);
      await expect
        .poll(() => fs.readFileSync(filePath, "utf8"), { timeout: 15000 })
        .toMatch(/^icon: ph:acorn$/m);
      expect(fs.readFileSync(filePath, "utf8")).toContain(
        "title: Frontmatter icon",
      );

      // Reopen: the meta-bar chip renders the Phosphor icon as inline SVG.
      await window.keyboard.press(`${MOD}+w`);
      await expect(window.locator("iframe.webview.ready")).toHaveCount(0, {
        timeout: 10000,
      });
      await window.keyboard.press(`${MOD}+p`);
      await window.keyboard.type(FIXTURE);
      await window.keyboard.press("Enter");
      frame = await waitForEditor(window);
      const glyph = metaChip(frame).locator(".icon-svg");
      await expect(glyph.locator("svg")).toHaveCount(1, { timeout: 15000 });
      await expect(glyph).not.toHaveClass(/icon-missing/);

      // Remove icon from the chip → the saved file has no `icon:` line.
      await metaChip(frame).click();
      const reopenedDialog = picker(frame);
      await expect(reopenedDialog).toBeVisible();
      // Under a full parallel E2E run the first click on the freshly reopened
      // editor's picker intermittently did not close it (passes 3/3 alone);
      // retry the click until the dialog is gone. Remove still has to work.
      await expect(async () => {
        if ((await reopenedDialog.count()) > 0) {
          await reopenedDialog
            .getByRole("button", { name: "Remove icon" })
            .click({ timeout: 2000 });
        }
        await expect(reopenedDialog).toHaveCount(0, { timeout: 2000 });
      }).toPass({ timeout: 15000 });
      await expect(metaChip(frame)).toHaveCount(0);

      await frame
        .locator(".tiptap.ProseMirror p", { hasText: "Body paragraph" })
        .click();
      await window.keyboard.press(`${MOD}+s`);
      await expect
        .poll(() => fs.readFileSync(filePath, "utf8"), { timeout: 15000 })
        .not.toMatch(/^icon:/m);
      const saved = fs.readFileSync(filePath, "utf8");
      expect(saved).toMatch(/^---\ntitle: Frontmatter icon\n---\n/);
    } finally {
      await session.teardown("frontmatter-icons");
    }
  });
});
