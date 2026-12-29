import { test, expect } from "@playwright/test";
import path from "path";
import { hasBaselines, NO_BASELINES_REASON } from "./visualBaselines";

/**
 * @visual — the Folders view (spec 171): the workspace root at the centre,
 * folders on depth rings under the Canvas2D engine (spec 221), each note
 * under the folder holding it, folder nodes in the --graph-folder colour
 * and the "Folders" legend row.
 * Prerequisite: `npm run build:debug && npm run build:playwright-harness`.
 */
const GRAPH_HARNESS = `file://${path.resolve(__dirname, "harness", "graph-harness.html")}`;

test("@visual graph: Folders view tree, rings and legend", async ({ page }) => {
  test.skip(
    !hasBaselines(__filename) &&
      !["all", "changed"].includes(test.info().config.updateSnapshots),
    NO_BASELINES_REASON,
  );
  await page.emulateMedia({ reducedMotion: "reduce" });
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
  // The lazy engine mounts, fits the depth rings under reduced motion, then idles.
  await page.waitForFunction(
    () => {
      const host = document
        .querySelector("foam-graph")
        ?.shadowRoot?.querySelector("foam-graph-canvas") as
        | (HTMLElement & {
            rendererScene?: {
              engine?: { entrance?: { isActive: boolean }; raf: number | null };
            };
          })
        | null;
      const engine = host?.rendererScene?.engine;
      return !!engine && !engine.entrance?.isActive && engine.raf === null;
    },
    { timeout: 10_000 },
  );
  await page.waitForTimeout(250);
  await page.mouse.move(0, 0);

  await expect(legend).toHaveScreenshot("graph-folders-legend.png");
  await expect(page.locator(".graph-stage")).toHaveScreenshot(
    "graph-folders-canvas.png",
    { maxDiffPixelRatio: 0.02 },
  );
});
