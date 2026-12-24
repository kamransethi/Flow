/**
 * The meta bar's VIEW FRONTMATTER button must show the document's
 * frontmatter. Regression: since the raw editor was removed (spec 091) the
 * button toggled a `.frontmatter-block` node that the editor never
 * registers, so clicking it did nothing. Frontmatter lives in the
 * Inspector's Properties tab; the button now opens it.
 */
import { test, expect } from "@playwright/test";
import { launchVSCode, waitForEditor } from "./helpers/launch";

test.describe("View frontmatter", () => {
  test("VIEW FRONTMATTER opens the Properties tab", async () => {
    const session = await launchVSCode();
    try {
      const frame = await waitForEditor(session.window);

      // Start from a known tab (the last tab is restored from localStorage).
      await frame.locator('[role="tab"][data-tab="outline"]').click();
      await expect(
        frame.locator('[role="tab"][data-tab="properties"]'),
      ).toHaveAttribute("aria-selected", "false");

      await frame.locator(".frontmatter-view-btn").click();

      await expect(
        frame.locator('[role="tab"][data-tab="properties"]'),
      ).toHaveAttribute("aria-selected", "true", { timeout: 5000 });
      await expect(
        frame.locator('.inspector-tab-panel[data-tab="properties"]'),
      ).toBeVisible();
    } finally {
      await session.teardown("view-frontmatter");
    }
  });
});
