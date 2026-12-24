import { test, expect } from "@playwright/test";
import { launchVSCode, waitForEditor, MOD } from "./helpers/launch";

test.describe("Editor shell", () => {
  test("@smoke shows the Flow titlebar above the ribbon, one paper card, status strip and Find empty state", async () => {
    const session = await launchVSCode("sample.md", {
      "flow.aiConnection": "disabled",
      "flow.llmVisionProvider": "Disabled",
    });
    try {
      const frame = await waitForEditor(session.window);
      await expect(frame.locator(".tiptap.ProseMirror")).toBeVisible({
        timeout: 30000,
      });

      const titlebar = frame.locator(".flow-titlebar");
      await expect(titlebar).toBeVisible();
      await expect(titlebar.locator(".flow-doc-name")).toHaveText("sample.md");
      await expect(titlebar.locator(".flow-cmd-search")).toContainText(
        "Search notes and commands",
      );
      await expect(titlebar.locator(".flow-unsaved")).toBeHidden();

      const geometry = await frame.evaluate(() => {
        const bar = document
          .querySelector(".flow-titlebar")!
          .getBoundingClientRect();
        const toolbar = document
          .querySelector(".formatting-toolbar")!
          .getBoundingClientRect();
        const papers = document.querySelectorAll(".editor-paper").length;
        const nested = document.querySelectorAll(
          ".editor-paper .editor-paper",
        ).length;
        const inner = document.querySelector(
          ".editor-paper .markdown-editor",
        ) as HTMLElement;
        const innerStyle = getComputedStyle(inner);
        return {
          toolbarBelowTitlebar: toolbar.top >= bar.bottom - 1,
          papers,
          nested,
          innerBorder: innerStyle.borderTopWidth,
          innerShadow: innerStyle.boxShadow,
        };
      });
      expect(geometry).toEqual({
        toolbarBelowTitlebar: true,
        papers: 1,
        nested: 0,
        innerBorder: "0px",
        innerShadow: "none",
      });

      // Typing marks the document unsaved in the shared titlebar pill.
      await frame
        .locator(".tiptap.ProseMirror p", { hasText: "This is a sample" })
        .first()
        .click();
      await session.window.keyboard.type("X");
      await expect(titlebar.locator(".flow-unsaved")).toBeVisible();
      await session.window.keyboard.press(`${MOD}+s`);
      await expect(titlebar.locator(".flow-unsaved")).toBeHidden({
        timeout: 15000,
      });

      const statusbar = frame.locator(".flow-statusbar");
      await expect(statusbar).toBeVisible();
      await expect(statusbar).toContainText(/\d+ words/);
      await expect(statusbar).toContainText("UTF-8");
      expect(
        await statusbar
          .locator("button.flow-status-item")
          .evaluateAll((items) => items.length),
      ).toBeGreaterThanOrEqual(4);

      // Find is a ribbon button (or the » overflow at narrow widths) and zero
      // matches show the empty state.
      const find = frame.locator(
        ".formatting-toolbar [data-toolbar-item='find']",
      );
      if (await find.isVisible()) {
        await find.click();
      } else {
        await frame
          .locator(".formatting-toolbar [data-toolbar-item='overflow']")
          .click();
        await frame.getByRole("menuitem", { name: /Find and replace/ }).click();
      }
      await expect(frame.locator(".ui-find-bar")).toBeVisible();
      const input = frame.locator('.ui-find-bar input[data-role="search"]');
      await input.fill("zzzz-no-match");
      const empty = frame.locator(".ui-find-bar-empty");
      await expect(empty).toBeVisible();
      await expect(empty).toContainText(
        "No matches for \u201czzzz-no-match\u201d",
      );
      await empty.getByRole("button", { name: "Clear search" }).click();
      await expect(input).toHaveValue("");
      await expect(empty).toBeHidden();
      await session.window.keyboard.press("Escape");
    } finally {
      await session.teardown("editor-shell");
    }
  });
});
