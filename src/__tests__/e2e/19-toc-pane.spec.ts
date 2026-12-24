import { test, expect } from "@playwright/test";
import { launchVSCode, waitForEditor } from "./helpers/launch";
import { startRecordPhase, recordStep, RECORD } from "./helpers/record";

test.describe("TOC Pane", () => {
  test("document headings are rendered for TOC population", async () => {
    const session = await launchVSCode();
    try {
      const frame = await waitForEditor(session.window);
      const editor = frame.locator(".tiptap.ProseMirror");
      await expect(editor).toBeVisible({ timeout: 30000 });

      const h1 = editor.locator("h1").first();
      await expect(h1).toBeVisible();
      const h2s = editor.locator("h2");
      await expect(h2s.first()).toBeVisible();

      if (RECORD) {
        startRecordPhase("19-toc-pane");
        await recordStep(500);
        const activityIcon = session.window
          .locator('[title*="Flow" i]')
          .first();
        if (await activityIcon.isVisible()) {
          await activityIcon.click();
          await recordStep(1000);
        }
      }
    } finally {
      await session.teardown("toc-pane");
    }
  });

  // Regression: an in-flow element after `.editor-layout` (the hidden floating
  // selection bar was appended to <body> at startup) made the page taller than
  // the layout, so at the bottom of the page the sticky Inspector was pushed up
  // and its Outline/Properties/Links tabs slid under the formatting toolbar.
  // Only reproduces with the selection toolbar enabled; when it's off the bar
  // is removed from the DOM on settings load.
  test("tabs stay below the toolbar when scrolled to the bottom", async () => {
    const session = await launchVSCode("long-document.md", {
      "flow.showSelectionToolbar": true,
    });
    try {
      const frame = await waitForEditor(session.window);
      await expect(frame.locator(".tiptap.ProseMirror")).toBeVisible({
        timeout: 30000,
      });
      const tabs = frame.locator('.inspector.is-open [role="tablist"]');
      await expect(tabs).toBeVisible();

      const offset = () =>
        frame.evaluate(() => {
          const toolbar = document.querySelector(".formatting-toolbar")!;
          const tabStrip = document.querySelector(
            '.inspector [role="tablist"]',
          )!;
          return (
            tabStrip.getBoundingClientRect().top -
            toolbar.getBoundingClientRect().bottom
          );
        });

      expect(await offset()).toBeGreaterThanOrEqual(-1);
      await frame.evaluate(() =>
        window.scrollTo(0, document.documentElement.scrollHeight),
      );
      await expect
        .poll(() => frame.evaluate(() => window.scrollY))
        .toBeGreaterThan(0);
      expect(await offset()).toBeGreaterThanOrEqual(-1);
    } finally {
      await session.teardown("toc-pane-scroll-bottom");
    }
  });
});
