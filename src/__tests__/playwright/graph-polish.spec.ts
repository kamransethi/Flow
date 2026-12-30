import { test, expect, type Page } from "@playwright/test";
import path from "path";

/**
 * Spec 143/221 acceptance in the real graph bundle: the settings sheet floats
 * over the canvas, one floating toolbar, focus arcs/sparks only while focused,
 * reduced motion, and the Canvas2D shell contract. Prerequisite:
 * `npm run build:debug && npm run build:playwright-harness`.
 */
const GRAPH_HARNESS = `file://${path.resolve(__dirname, "harness", "graph-harness.html")}`;
const ROADMAP = "/workspace::roadmap.md";

async function waitForSettled(page: Page): Promise<void> {
  await page.waitForFunction(
    () => {
      const host = document
        .querySelector("foam-graph")
        ?.shadowRoot?.querySelector("foam-graph-canvas") as
        | (HTMLElement & {
            rendererScene?: {
              engine?: {
                entrance?: { isActive: boolean };
                raf: number | null;
              };
            };
          })
        | null;
      const engine = host?.rendererScene?.engine;
      return !!engine && !engine.entrance?.isActive && engine.raf === null;
    },
    { timeout: 10_000 },
  );
}

async function openGraph(page: Page): Promise<void> {
  await page.setViewportSize({ width: 1000, height: 640 });
  await page.goto(`${GRAPH_HARNESS}?fixture=missing`);
  await expect(
    page.getByRole("group", { name: "Colour legend" }).locator("li"),
  ).toHaveCount(2, { timeout: 10_000 });
  await waitForSettled(page);
}

type GraphCanvasHost = HTMLElement & {
  arcCount(): number;
  sparkCount(): number;
  centerOnNode(id: string, zoom?: number, duration?: number): void;
  zoomBy(factor: number, duration?: number): void;
  zoomPercent(): number;
};

async function canvasCounts(
  page: Page,
): Promise<{ arcs: number; sparks: number }> {
  return page.evaluate(() => {
    const host = document
      .querySelector("foam-graph")
      ?.shadowRoot?.querySelector("foam-graph-canvas") as GraphCanvasHost;
    return { arcs: host.arcCount(), sparks: host.sparkCount() };
  });
}

test.describe("@smoke graph polish: toolbar and sheet", () => {
  test("one floating toolbar holds zoom, Fit, Reset and 2D/3D while Export and Settings sit in the header", async ({
    page,
  }) => {
    await openGraph(page);
    const toolbars = page.getByRole("toolbar");
    await expect(toolbars).toHaveCount(1);
    const bar = toolbars.first();
    for (const name of [
      "Zoom out",
      "Zoom in",
      "Fit graph to view",
      "Reset view",
      "Refresh",
    ]) {
      await expect(bar.getByRole("button", { name })).toBeVisible();
    }
    await expect(bar.locator("#graphZoomReadout")).toBeVisible();
    await expect(
      bar.getByRole("radiogroup", { name: "Graph view: 2D or 3D" }),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Export as PNG" }),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Graph settings", exact: true }),
    ).toBeVisible();
    // The old separate "View" pill is gone.
    await expect(page.locator(".graph-view-mode-label")).toHaveCount(0);
  });

  test("the toolbar is one roving tab stop with arrow-key navigation", async ({
    page,
  }) => {
    await openGraph(page);
    const bar = page.getByRole("toolbar").first();
    const stops = await bar
      .locator(
        "button:not([tabindex='-1']), [role='radio']:not([tabindex='-1'])",
      )
      .count();
    expect(stops).toBe(1);
    await bar.locator("button[tabindex='0'], [tabindex='0']").first().focus();
    const first = await page.evaluate(
      () => document.activeElement?.getAttribute("aria-label") ?? "",
    );
    await page.keyboard.press("ArrowRight");
    const second = await page.evaluate(
      () => document.activeElement?.getAttribute("aria-label") ?? "",
    );
    expect(second).not.toBe(first);
    expect(
      await bar.evaluate(
        (el, a) => el.contains(a),
        await page.evaluateHandle(() => document.activeElement),
      ),
    ).toBe(true);
  });

  test("opening the settings sheet floats over the canvas without narrowing it", async ({
    page,
  }) => {
    await openGraph(page);
    const canvas = page.locator("foam-graph-canvas");
    const before = await canvas.boundingBox();
    await page.getByRole("button", { name: "Graph settings" }).click();
    const sheet = page.locator("#graphSettingsSheet");
    await expect(sheet).toBeVisible();
    const after = await canvas.boundingBox();
    expect(after?.width).toBe(before?.width);
    const sheetBox = await sheet.boundingBox();
    expect(sheetBox).not.toBeNull();
    // It sits on top of the canvas area, not beside it.
    expect(sheetBox!.x).toBeLessThan(before!.x + before!.width);
    expect(sheetBox!.x + sheetBox!.width).toBeLessThanOrEqual(
      before!.x + before!.width + 1,
    );
  });

  test("Esc closes the sheet and returns focus to the Settings button", async ({
    page,
  }) => {
    await openGraph(page);
    const settings = page.getByRole("button", { name: "Graph settings" });
    await settings.click();
    await expect(page.locator("#graphSettingsSheet")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.locator("#graphSettingsSheet")).toBeHidden();
    await expect(settings).toBeFocused();
  });

  test("the sheet has a Labels control with Hover, Zoom and Always", async ({
    page,
  }) => {
    await openGraph(page);
    await page.getByRole("button", { name: "Graph settings" }).click();
    const group = page
      .locator("#graphSettingsSheet")
      .getByRole("radiogroup", { name: /labels/i });
    await expect(group.getByRole("radio")).toHaveText([
      "Hover",
      "Zoom",
      "Always",
    ]);
    await expect(group.getByRole("radio", { name: "Zoom" })).toHaveAttribute(
      "aria-checked",
      "true",
    );
  });
});

test.describe("@smoke graph polish: motion and arcs", () => {
  test("at rest no focus arcs or sparks are active", async ({ page }) => {
    await openGraph(page);
    expect(await canvasCounts(page)).toEqual({ arcs: 0, sparks: 0 });
  });

  test("with a focused node arcs and sparks are active", async ({ page }) => {
    await openGraph(page);
    await page.evaluate((id) => {
      (
        document.querySelector("foam-graph") as unknown as {
          selectNote(id: string): void;
        }
      ).selectNote(id);
    }, ROADMAP);
    await expect
      .poll(async () => (await canvasCounts(page)).arcs)
      .toBeGreaterThan(0);
    const counts = await canvasCounts(page);
    expect(counts.sparks).toBeGreaterThan(0);
  });

  test("prefers-reduced-motion: no sparks even when focused", async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await openGraph(page);
    await page.evaluate((id) => {
      (
        document.querySelector("foam-graph") as unknown as {
          selectNote(id: string): void;
        }
      ).selectNote(id);
    }, ROADMAP);
    await expect
      .poll(async () => (await canvasCounts(page)).arcs)
      .toBeGreaterThan(0);
    await waitForSettled(page);
    expect((await canvasCounts(page)).sparks).toBe(0);
  });

  test("prefers-reduced-motion: camera transitions use duration 0", async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await openGraph(page);
    const counts = await page.evaluate((id) => {
      const host = document
        .querySelector("foam-graph")
        ?.shadowRoot?.querySelector("foam-graph-canvas") as GraphCanvasHost;
      host.centerOnNode(id, 2, 300);
      const afterCenter = host.zoomPercent();
      host.zoomBy(1.5, 300);
      const afterZoom = host.zoomPercent();
      return { afterCenter, afterZoom };
    }, ROADMAP);
    expect(counts.afterCenter).toBe(200);
    expect(counts.afterZoom).toBe(300);
  });

  test("Refresh is a 2D-only toolbar action", async ({ page }) => {
    await openGraph(page);
    const refresh = page.getByRole("button", { name: "Refresh" });
    await expect(refresh).toBeVisible();
    await page
      .getByRole("radiogroup", { name: "Graph view: 2D or 3D" })
      .getByRole("radio", { name: "3D" })
      .click();
    await expect(page.locator("foam-graph-canvas-3d")).toBeVisible({
      timeout: 5_000,
    });
    await expect(refresh).toBeHidden();
    await page
      .getByRole("radiogroup", { name: "Graph view: 2D or 3D" })
      .getByRole("radio", { name: "2D" })
      .click();
    await expect(page.locator("foam-graph-canvas")).toBeVisible({
      timeout: 5_000,
    });
    await expect(refresh).toBeVisible();
  });
});
