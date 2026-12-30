import { test, expect } from "@playwright/test";
import * as fs from "fs";
import * as path from "path";
import { launchVSCode, waitForEditor } from "./helpers/launch";

/**
 * Spec 256: `\newpage` splits flat, numbered pages; `---` stays a divider
 * inside a page; no shadow panels above/below breaks (Kamran hand-test
 * defect, 2026-12-29). Screenshot lands in test-output/e2e/screenshots/
 * for visual proof.
 */
test.describe("Page view", () => {
  test("newpage breaks split flat pages and a rule stays inside its page", async () => {
    const session = await launchVSCode("page-view.md", {
      "flow.theme": "light",
      "workbench.colorTheme": "Default Light Modern",
    });
    try {
      const { window } = session;
      const frame = await waitForEditor(window);
      await expect(frame.locator(".tiptap.ProseMirror")).toBeVisible({
        timeout: 30000,
      });

      const labels = frame.locator(".page-view-page-label");
      await expect(labels).toHaveCount(3, { timeout: 30000 });
      await expect(labels.nth(0)).toHaveText("Page 1");
      await expect(labels.nth(1)).toHaveText("Page 2");
      await expect(labels.nth(2)).toHaveText("Page 3");
      await expect(frame.locator(".page-view-break")).toHaveCount(2);

      // The `---` divider is ordinary content on page 1, not a split.
      const rule = frame.locator("hr.page-view-node");
      await expect(rule).toHaveCount(1);

      // Flat: no shadow on any page edge, break band or empty page.
      const shadows = await frame
        .locator(
          ".page-view-page-start, .page-view-page-end, .page-view-break, .page-view-empty-page",
        )
        .evaluateAll((els) => els.map((el) => getComputedStyle(el).boxShadow));
      expect(shadows.length).toBeGreaterThan(0);
      expect(new Set(shadows)).toEqual(new Set(["none"]));

      const shotDir = path.join(
        process.cwd(),
        "test-output",
        "e2e",
        "screenshots",
      );
      fs.mkdirSync(shotDir, { recursive: true });
      await window.screenshot({
        path: path.join(shotDir, "page-view-newpage-flat.png"),
      });
    } finally {
      await session.teardown("page-view");
    }
  });
});
