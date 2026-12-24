/**
 * Link health reacts to linked files, not only to markdown: deleting an
 * image a document links to must show up in the broken-links status bar, and
 * restoring it must clear it again. Regression: only .md and indexed
 * resource files were watched, and the status bar ignored wikilinks.
 */
import { test, expect, type Frame } from "@playwright/test";
import * as fs from "fs";
import * as path from "path";
import { launchVSCode, waitForEditor } from "./helpers/launch";

async function brokenCount(frame: Frame): Promise<number> {
  const item = frame.locator(
    '.flow-status-host-item[data-status-id="flow.status.graph"]',
  );
  if ((await item.count()) === 0) return 0;
  const text = (await item.first().textContent()) ?? "";
  return Number(/(\d+)\s+broken link/.exec(text)?.[1] ?? 0);
}

test.describe("Linked-file link health", () => {
  test("deleting and restoring a linked image updates the broken-links count", async () => {
    const session = await launchVSCode();
    try {
      const { window, workspaceDir } = session;
      const frame = await waitForEditor(window);

      // The fixtures already contain some broken links (e.g. sample.md's
      // [[related-notes]]); sample.md also links ./sample-image.png, which
      // exists. Wait for the first index, then measure relative to it.
      await expect
        .poll(() => brokenCount(frame), { timeout: 20_000 })
        .toBeGreaterThan(0);
      await window.waitForTimeout(1000);
      const baseline = await brokenCount(frame);

      const image = path.join(workspaceDir, "sample-image.png");
      const bytes = fs.readFileSync(image);
      fs.rmSync(image);
      await expect
        .poll(() => brokenCount(frame), { timeout: 20_000 })
        .toBe(baseline + 1);

      fs.writeFileSync(image, bytes);
      await expect
        .poll(() => brokenCount(frame), { timeout: 20_000 })
        .toBe(baseline);
    } finally {
      await session.teardown("linked-file-health");
    }
  });
});
