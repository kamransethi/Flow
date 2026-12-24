import { test, expect } from "@playwright/test";
import path from "path";
import { hasBaselines, NO_BASELINES_REASON } from "./visualBaselines";

/**
 * @visual — the missing-note look (spec 130): a hollow node with a dashed
 * coral ring, the coral "q3-plan (missing)" label, dashed faded edges and
 * the "Missing note" legend row with its dashed swatch. Compare with
 * specs/130-graph-missing-notes/mockup.html.
 *
 * The fixture arrives as the first payload (`?fixture=missing`), so the
 * layout runs a fixed 100 ticks and settles the same way every time.
 * Prerequisite: `npm run build:debug && npm run build:playwright-harness`.
 */
const GRAPH_HARNESS = `file://${path.resolve(__dirname, "harness", "graph-harness.html")}`;

test("@visual graph: missing note ring, label, edges and legend", async ({
  page,
}) => {
  // Screenshot-only: skip where no baseline exists, unless writing them.
  test.skip(
    !hasBaselines(__filename) &&
      !["all", "changed"].includes(test.info().config.updateSnapshots),
    NO_BASELINES_REASON,
  );
  await page.setViewportSize({ width: 900, height: 560 });
  await page.goto(`${GRAPH_HARNESS}?fixture=missing`);
  const legend = page.getByRole("group", { name: "Colour legend" });
  await expect(legend.locator("li")).toHaveText(["Notes4", "Missing note1"], {
    timeout: 10_000,
  });
  // Layout stops after 100 ticks, then zooms to fit over 500 ms.
  await page.waitForTimeout(2_500);
  await page.mouse.move(0, 0);

  await expect(legend).toHaveScreenshot("graph-missing-legend.png");
  await expect(page.locator(".graph-stage")).toHaveScreenshot(
    "graph-missing-canvas.png",
    { maxDiffPixelRatio: 0.01 },
  );
});
