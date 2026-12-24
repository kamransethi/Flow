/**
 * Spec 121 SC-001 (panel icon sets) — wiring only a real VS Code window can
 * prove: the panel icon widget opens the multi-set picker, a Phosphor and a
 * Font Awesome pick plus "Remove icon" reach the saved file as
 * `:icon[set:name]:` shortcodes (codicons stay `:name:`), and reopening the
 * file renders the picked icons as inline SVG glyphs again.
 */
import { test, expect, type Frame } from "@playwright/test";
import * as fs from "fs";
import * as path from "path";
import { launchVSCode, waitForEditor, MOD } from "./helpers/launch";

const FIXTURE = "panels-icons.md";

/** The four panel icon buttons, in document order (Alpha … Delta). */
function iconButtons(frame: Frame) {
  return frame.locator('[data-display-mode="panels"] .panel-icon-col');
}

function picker(frame: Frame) {
  return frame.getByRole("dialog", { name: "Choose an icon" });
}

test.describe("Panel icon sets", () => {
  test("Phosphor and Font Awesome picks and Remove icon survive save and reopen", async () => {
    const session = await launchVSCode(FIXTURE);
    try {
      const { window, workspaceDir } = session;
      const filePath = path.join(workspaceDir, FIXTURE);
      let frame = await waitForEditor(window);
      await expect(frame.locator(".tiptap.ProseMirror")).toBeVisible({
        timeout: 30000,
      });
      await expect(iconButtons(frame)).toHaveCount(4, { timeout: 15000 });

      // Beta: search "rocket", switch to the Phosphor tab, pick the bold
      // weight.
      await iconButtons(frame).nth(1).click();
      const dialog = picker(frame);
      await expect(dialog).toBeVisible();
      await dialog
        .getByRole("searchbox", { name: "Search icons" })
        .fill("rocket");
      await dialog.getByRole("tab", { name: "Phosphor", exact: true }).click();
      await dialog.getByRole("button", { name: "Bold", exact: true }).click();
      await dialog
        .getByRole("gridcell", {
          name: "ph:rocket-bold, Phosphor",
          exact: true,
        })
        .click();
      await expect(dialog).toHaveCount(0);
      await expect(
        iconButtons(frame).nth(1).locator(".icon-svg svg"),
      ).toHaveCount(1);

      // Gamma: a Font Awesome Solid icon.
      await iconButtons(frame).nth(2).click();
      await expect(dialog).toBeVisible();
      await dialog
        .getByRole("searchbox", { name: "Search icons" })
        .fill("house");
      await dialog
        .getByRole("tab", { name: "Font Awesome", exact: true })
        .click();
      await dialog
        .getByRole("gridcell", {
          name: "fa6-solid:house, Font Awesome Solid",
          exact: true,
        })
        .click();
      await expect(dialog).toHaveCount(0);

      // Delta: Remove icon.
      await iconButtons(frame).nth(3).click();
      await expect(dialog).toBeVisible();
      await dialog.getByRole("button", { name: "Remove icon" }).click();
      await expect(dialog).toHaveCount(0);
      await expect(
        iconButtons(frame).nth(3).locator(".codicon-add"),
      ).toHaveCount(1);

      // Save through VS Code and read the file from disk.
      await frame
        .locator(".tiptap.ProseMirror p", { hasText: "Closing" })
        .click();
      await window.keyboard.press(`${MOD}+s`);
      await expect
        .poll(() => fs.readFileSync(filePath, "utf8"), { timeout: 15000 })
        .toContain(":icon[ph:rocket-bold]:<br>Beta");
      const saved = fs.readFileSync(filePath, "utf8");
      expect(saved).toContain(":check:<br>Alpha");
      expect(saved).toContain(":icon[fa6-solid:house]:<br>Gamma");
      expect(saved).not.toContain(":star:");
      expect(saved).toMatch(/\|\s*Delta<br>Loses its icon\s*\|/);

      // Reopen: close the editor, open the file again from Quick Open.
      await window.keyboard.press(`${MOD}+w`);
      await expect(window.locator("iframe.webview.ready")).toHaveCount(0, {
        timeout: 10000,
      });
      await window.keyboard.press(`${MOD}+p`);
      await window.keyboard.type(FIXTURE);
      await window.keyboard.press("Enter");
      frame = await waitForEditor(window);
      await expect(iconButtons(frame)).toHaveCount(4, { timeout: 15000 });
      await expect(
        iconButtons(frame).nth(0).locator(".codicon-check"),
      ).toHaveCount(1);
      for (const i of [1, 2]) {
        const glyph = iconButtons(frame).nth(i).locator(".icon-svg");
        await expect(glyph.locator("svg")).toHaveCount(1);
        await expect(glyph).not.toHaveClass(/icon-missing/);
      }
      await expect(
        iconButtons(frame).nth(3).locator(".codicon-add"),
      ).toHaveCount(1);
    } finally {
      await session.teardown("panel-icons");
    }
  });
});
