import { test, expect } from "@playwright/test";
import path from "path";
import { hasBaselines, NO_BASELINES_REASON } from "./visualBaselines";

/**
 * @visual — the Folders view (spec 171): the workspace root at the centre,
 * folders on depth rings, each note under the folder holding it, folder
 * nodes in the --graph-folder colour and the "Folders" legend row.
 * Prerequisite: `npm run build:debug && npm run build:playwright-harness`.
 */
const GRAPH_HARNESS = `file://${path.resolve(__dirname, "harness", "graph-harness.html")}`;

test("@visual graph: Folders view tree, rings and legend", async ({ page }) => {
  test.skip(
    !hasBaselines(__filename) &&
      !["all", "changed"].includes(test.info().config.updateSnapshots),
    NO_BASELINES_REASON,
  );
  await page.setViewportSize({ width: 900, height: 560 });
  await page.goto(`${GRAPH_HARNESS}?fixture=folders`);
  const legend = page.getByRole("group", { name: "Colour legend" });
  await expect(legend.locator("li")).toHaveText(["Notes5", "Missing note1"], {
    timeout: 10_000,
  });
  await page
    .getByRole("radiogroup", { name: /Graph shows/ })
    .getByRole("radio", { name: "Folders" })
    .click();
  await expect(legend.locator("li")).toHaveText(["Folders5", "Notes5"]);
  // Layout settles, then zooms to fit.
  await page.waitForTimeout(2_500);
  await page.mouse.move(0, 0);

  await expect(legend).toHaveScreenshot("graph-folders-legend.png");
  await expect(page.locator(".graph-stage")).toHaveScreenshot(
    "graph-folders-canvas.png",
    { maxDiffPixelRatio: 0.02 },
  );
});
