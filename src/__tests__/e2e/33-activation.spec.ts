import { test, expect } from "@playwright/test";
import { launchVSCode, waitForEditor } from "./helpers/launch";

/**
 * Spec 141, AC 14: with `onStartupFinished` gone the extension still activates
 * when a Markdown file opens, so the Flow status items and the Flow sidebar
 * are available.
 */
test.describe("Activation without onStartupFinished", () => {
  test("@smoke opening a Markdown file shows the Flow status items and sidebar", async () => {
    const session = await launchVSCode("sample.md");
    try {
      const { window } = session;
      const frame = await waitForEditor(window);
      await expect(frame.locator(".tiptap.ProseMirror")).toBeVisible({
        timeout: 30000,
      });

      // Host status items render once inside the editor's shared Flow status bar.
      await expect(frame.locator(".flow-statusbar")).toBeVisible({
        timeout: 20000,
      });
      for (const id of ["flow.status.graph", "flow.status.writing"]) {
        await expect(
          frame.locator(`.flow-status-host-item[data-status-id="${id}"]`),
        ).toBeVisible({ timeout: 20000 });
      }

      // The Flow activity-bar container is contributed statically and opens on Home (spec 160).
      const flowTab = window
        .locator('.activitybar .action-label[aria-label^="Flow"]')
        .first();
      await expect(flowTab).toBeVisible();
      await flowTab.click({ force: true }); // the problems badge overlaps the icon
      // A container with one view hides that view's pane header, so check it is attached.
      await expect(
        window.locator('.part.sidebar .pane-header[aria-label*="Home"]'),
      ).toHaveCount(1, { timeout: 15000 });
    } finally {
      await session.teardown("activation");
    }
  });

  test("Flow Home is visible by default; a legacy flow.home.enabled=false is ignored", async () => {
    const session = await launchVSCode("sample.md", {
      "flow.home.enabled": false,
    });
    try {
      const { window } = session;
      const frame = await waitForEditor(window);
      await expect(frame.locator(".tiptap.ProseMirror")).toBeVisible({
        timeout: 30000,
      });
      const flowTab = window
        .locator('.activitybar .action-label[aria-label^="Flow"]')
        .first();
      await expect(flowTab).toBeVisible({ timeout: 15000 });
      await flowTab.click({ force: true }); // the problems badge overlaps the icon
      await expect(
        window.locator('.part.sidebar .pane-header[aria-label*="Home"]'),
      ).toHaveCount(1, { timeout: 15000 });
    } finally {
      await session.teardown("activation-home-visible");
    }
  });
});
