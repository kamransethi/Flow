import { test, expect } from "@playwright/test";
import path from "path";
import { hasBaselines, NO_BASELINES_REASON } from "./visualBaselines";

/**
 * @visual — the missing-note look (spec 130): a hollow node with a dashed
 * coral ring under the Canvas2D engine (spec 221), the coral "q3-plan
 * (missing)" label, dashed faded edges and the "Missing note" legend row with
 * its dashed swatch. Compare with specs/130-graph-missing-notes/mockup.html.
 *
 * The fixture is neutral and deterministic; reduced motion snaps the Bloom
 * entrance to the fit view so screenshots show the settled overview.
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
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.setViewportSize({ width: 900, height: 560 });
  await page.goto(`${GRAPH_HARNESS}?fixture=missing`);
  const legend = page.getByRole("group", { name: "Colour legend" });
  await expect(legend.locator("li")).toHaveText(["Notes4", "Missing note1"], {
    timeout: 10_000,
  });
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

  await expect(legend).toHaveScreenshot("graph-missing-legend.png");
  await expect(page.locator(".graph-stage")).toHaveScreenshot(
    "graph-missing-canvas.png",
    { maxDiffPixelRatio: 0.01 },
  );
});
