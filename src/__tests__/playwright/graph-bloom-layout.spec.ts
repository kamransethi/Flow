import { test, expect, type Page } from "@playwright/test";
import * as fs from "fs";
import path from "path";

/**
 * Spec 221 regression: hand-test shape (44 nodes / 128 links) with long
 * labels and an unlinked root note. Labels must be visible at the default fit
 * camera, the orphan must stay near the graph, and fit must centre the whole
 * graph.
 */
const GRAPH_HARNESS = `file://${path.resolve(__dirname, "harness", "graph-harness.html")}`;
const SCREENSHOT_DIR = path.resolve(
  "specs/221-graph-2d-return/acceptance/graph-2d-return",
);
const ORPHAN_COUNTS = "44 nodes · 128 links";
const ORPHAN_NOTE_ID = "/workspace::CREDITS.md";

type Point = { x: number; y: number };
type EngineNode = {
  id: string;
  x: number;
  y: number;
  radius: number;
  degree: number;
  folderKey: string;
  info: { type: string; title: string };
};
type Bounds = { minX: number; minY: number; maxX: number; maxY: number };
type LayoutMetrics = {
  labels: number;
  labelTexts: string[];
  noteTitles: string[];
  zoom: number;
  camera: Point & { zoom: number };
  viewport: { width: number; height: number };
  bounds: Bounds;
  mainBounds: Bounds;
  boundsCentre: Point;
  screenBoundsCentre: Point;
  viewportCentre: Point;
  orphanDistance: number;
  mainRadius: number;
  orphanNearest: number;
  orphanNode: EngineNode | null;
  nodes: EngineNode[];
};

async function installLabelCounter(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const stats = { max: 0, current: 0, texts: [] as string[] };
    (window as unknown as { __labelStats: typeof stats }).__labelStats = stats;
    const proto = CanvasRenderingContext2D.prototype;
    const originalClear = proto.clearRect;
    const originalFillText = proto.fillText;
    proto.clearRect = function (
      this: CanvasRenderingContext2D,
      ...args: [number, number, number, number]
    ) {
      if (
        this.canvas instanceof HTMLCanvasElement &&
        this.canvas.classList.contains("graph-2d-labels")
      ) {
        stats.current = 0;
        stats.texts = [];
      }
      return originalClear.apply(this, args);
    };
    proto.fillText = function (
      this: CanvasRenderingContext2D,
      ...args: Parameters<CanvasRenderingContext2D["fillText"]>
    ) {
      if (
        this.canvas instanceof HTMLCanvasElement &&
        this.canvas.classList.contains("graph-2d-labels")
      ) {
        stats.current++;
        stats.texts.push(String(args[0]));
        if (stats.current > stats.max) stats.max = stats.current;
      }
      return originalFillText.apply(this, args);
    };
  });
}

async function openOrphan(page: Page): Promise<void> {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(`${GRAPH_HARNESS}?fixture=orphan`);
  await expect(page.locator("#statusLine")).toHaveText(ORPHAN_COUNTS, {
    timeout: 10_000,
  });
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
    { timeout: 15_000 },
  );
}

async function metrics(page: Page): Promise<LayoutMetrics> {
  return page.evaluate((orphanId) => {
    type Engine = {
      data: { nodes: EngineNode[] };
      camera: { state: Point & { zoom: number } };
      width: number;
      height: number;
    };
    const host = document
      .querySelector("foam-graph")
      ?.shadowRoot?.querySelector("foam-graph-canvas") as
      (HTMLElement & { rendererScene?: { engine?: Engine } }) | null;
    const engine = host!.rendererScene!.engine!;
    const nodes = engine.data.nodes.map((n) => ({
      id: n.id,
      x: n.x,
      y: n.y,
      radius: n.radius,
      degree: n.degree,
      folderKey: n.folderKey,
      info: n.info,
    }));
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const n of nodes) {
      minX = Math.min(minX, n.x - n.radius);
      minY = Math.min(minY, n.y - n.radius);
      maxX = Math.max(maxX, n.x + n.radius);
      maxY = Math.max(maxY, n.y + n.radius);
    }
    const boundsCentre = { x: (minX + maxX) / 2, y: (minY + maxY) / 2 };
    const camera = engine.camera.state;
    const screenBoundsCentre = {
      x: (boundsCentre.x - camera.x) * camera.zoom + engine.width / 2,
      y: (boundsCentre.y - camera.y) * camera.zoom + engine.height / 2,
    };
    const orphan = nodes.find((n) => n.id === orphanId) ?? null;
    const main = nodes.filter((n) => n.id !== orphanId);
    let mainBounds = {
      minX: Infinity,
      minY: Infinity,
      maxX: -Infinity,
      maxY: -Infinity,
    };
    let mainCx = 0;
    let mainCy = 0;
    for (const n of main) {
      mainBounds = {
        minX: Math.min(mainBounds.minX, n.x - n.radius),
        minY: Math.min(mainBounds.minY, n.y - n.radius),
        maxX: Math.max(mainBounds.maxX, n.x + n.radius),
        maxY: Math.max(mainBounds.maxY, n.y + n.radius),
      };
      mainCx += n.x;
      mainCy += n.y;
    }
    mainCx /= Math.max(1, main.length);
    mainCy /= Math.max(1, main.length);
    let mainRadius = 0;
    for (const n of main) {
      mainRadius = Math.max(mainRadius, Math.hypot(n.x - mainCx, n.y - mainCy));
    }
    let orphanDistance = -1;
    let orphanNearest = -1;
    if (orphan) {
      orphanDistance = Math.hypot(orphan.x - mainCx, orphan.y - mainCy);
      orphanNearest = Math.min(
        ...main.map((n) => Math.hypot(orphan.x - n.x, orphan.y - n.y)),
      );
    }
    const stats = (
      window as unknown as {
        __labelStats?: { current: number; max: number; texts: string[] };
      }
    ).__labelStats;
    return {
      labels: stats?.current ?? -1,
      labelTexts: stats?.texts ?? [],
      noteTitles: nodes
        .filter((n) => n.info.type === "note")
        .map((n) => n.info.title),
      zoom: camera.zoom,
      camera,
      viewport: { width: engine.width, height: engine.height },
      bounds: { minX, minY, maxX, maxY },
      mainBounds,
      boundsCentre,
      screenBoundsCentre,
      viewportCentre: { x: engine.width / 2, y: engine.height / 2 },
      orphanDistance,
      mainRadius,
      orphanNearest,
      orphanNode: orphan,
      nodes,
    };
  }, ORPHAN_NOTE_ID);
}

const WEBSITE = "/workspace::01_writing/website-redesign-overview.md";
const HANDBOOK = "/workspace::01_writing/team-handbook-overview.md";

async function nodePosition(
  page: Page,
  id: string,
): Promise<{ x: number; y: number }> {
  const pos = await page.evaluate((nodeId) => {
    const host = document
      .querySelector("foam-graph")
      ?.shadowRoot?.querySelector("foam-graph-canvas") as
      | (HTMLElement & {
          nodeScreenPosition?: (id: string) => Point | null;
        })
      | null;
    return host?.nodeScreenPosition?.(nodeId) ?? null;
  }, id);
  expect(pos).not.toBeNull();
  return pos!;
}

async function graphActivity(
  page: Page,
): Promise<{ arcs: number; sparks: number }> {
  return page.evaluate(() => {
    const host = document
      .querySelector("foam-graph")
      ?.shadowRoot?.querySelector("foam-graph-canvas") as
      | (HTMLElement & { arcCount?: () => number; sparkCount?: () => number })
      | null;
    return { arcs: host?.arcCount?.() ?? 0, sparks: host?.sparkCount?.() ?? 0 };
  });
}

async function waitForEntrance(page: Page): Promise<void> {
  await page.waitForFunction(
    () => {
      const host = document
        .querySelector("foam-graph")
        ?.shadowRoot?.querySelector("foam-graph-canvas") as
        | (HTMLElement & {
            rendererScene?: {
              engine?: { entrance?: { isActive: boolean } };
            };
          })
        | null;
      return !!host?.rendererScene?.engine?.entrance?.isActive;
    },
    { timeout: 10_000 },
  );
}

test.describe("@smoke graph layout regression (spec 221)", () => {
  test("orphan fixture shows note labels at fit, keeps the orphan in bounds and centres the fit", async ({
    page,
  }) => {
    await installLabelCounter(page);
    await openOrphan(page);
    const m = await metrics(page);
    const drawnNotes = m.noteTitles.filter((t) => m.labelTexts.includes(t));
    expect(drawnNotes.length).toBeGreaterThanOrEqual(
      Math.ceil(m.noteTitles.length * 0.9),
    );
    expect(m.labels).toBeGreaterThan(0);
    expect(m.orphanNode?.x).toBeGreaterThanOrEqual(m.mainBounds.minX);
    expect(m.orphanNode?.x).toBeLessThanOrEqual(m.mainBounds.maxX);
    expect(m.orphanNode?.y).toBeGreaterThanOrEqual(m.mainBounds.minY);
    expect(m.orphanNode?.y).toBeLessThanOrEqual(m.mainBounds.maxY);
    expect(m.orphanNearest).toBeLessThanOrEqual(m.mainRadius * 0.35);
    expect(
      Math.hypot(
        m.screenBoundsCentre.x - m.viewportCentre.x,
        m.screenBoundsCentre.y - m.viewportCentre.y,
      ),
    ).toBeLessThan(32);
  });

  test("Refresh settles back to the same centred fit with labels visible", async ({
    page,
  }) => {
    await installLabelCounter(page);
    await openOrphan(page);
    const before = await metrics(page);
    await page.locator("#graphReplayEntrance").click();
    await waitForEntrance(page);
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
      { timeout: 15_000 },
    );
    const after = await metrics(page);
    const drawn = after.noteTitles.filter((t) => after.labelTexts.includes(t));
    expect(drawn.length).toBeGreaterThanOrEqual(
      Math.ceil(after.noteTitles.length * 0.9),
    );
    expect(after.zoom).toBeCloseTo(before.zoom, 1);
    expect(
      Math.hypot(
        after.screenBoundsCentre.x - after.viewportCentre.x,
        after.screenBoundsCentre.y - after.viewportCentre.y,
      ),
    ).toBeLessThan(32);
  });

  test("reduced motion snaps the orphan fixture to the labelled, centred fit", async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await installLabelCounter(page);
    await openOrphan(page);
    const m = await metrics(page);
    const drawnNotes = m.noteTitles.filter((t) => m.labelTexts.includes(t));
    expect(drawnNotes.length).toBeGreaterThanOrEqual(
      Math.ceil(m.noteTitles.length * 0.9),
    );
    expect(m.orphanNearest).toBeLessThanOrEqual(m.mainRadius * 0.35);
    expect(
      Math.hypot(
        m.screenBoundsCentre.x - m.viewportCentre.x,
        m.screenBoundsCentre.y - m.viewportCentre.y,
      ),
    ).toBeLessThan(32);
  });

  test("hover focus, click opens note with no detail panel, focus chip/clear, spring drag, search and export work on the 44-node fixture", async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on("pageerror", (err) => errors.push(err.message));
    await installLabelCounter(page);
    await openOrphan(page);
    const host = page.locator("foam-graph-canvas");
    const box = await host.boundingBox();
    expect(box).not.toBeNull();
    const target = await nodePosition(page, WEBSITE);
    await page.mouse.move(box!.x + target.x, box!.y + target.y);
    const tooltip = host.locator("#tooltip");
    await expect(tooltip).toBeVisible({ timeout: 5_000 });
    await expect(tooltip).toContainText("Website Redesign");
    await expect
      .poll(async () => (await graphActivity(page)).arcs)
      .toBeGreaterThan(0);
    expect((await graphActivity(page)).sparks).toBeGreaterThan(0);
    await page.mouse.move(2, 2);
    await expect(tooltip).toBeHidden({ timeout: 5_000 });
    await expect.poll(async () => (await graphActivity(page)).arcs).toBe(0);

    await page.evaluate(() => {
      (
        window as unknown as { __vscodeMessageQueue: unknown[] }
      ).__vscodeMessageQueue = [];
    });
    await page.mouse.click(box!.x + target.x, box!.y + target.y);
    await expect(page.locator("#graphDetailCard")).toHaveCount(0);
    await page.waitForFunction(
      () =>
        (
          window as unknown as {
            __vscodeMessageQueue: Array<{
              type: string;
              payload?: { uri?: string };
            }>;
          }
        ).__vscodeMessageQueue.some(
          (m) =>
            m.type === "graph.openNote" &&
            m.payload?.uri ===
              "file:///workspace/01_writing/website-redesign-overview.md",
        ),
      { timeout: 5_000 },
    );
    await expect(page.locator("#graphFocusStatus")).toBeVisible();
    await expect(page.locator("#graphFocusStatus")).toContainText(
      "Focused: Website Redesign",
    );
    await expect
      .poll(async () => (await graphActivity(page)).arcs)
      .toBeGreaterThan(0);
    expect((await graphActivity(page)).sparks).toBeGreaterThan(0);
    await page.keyboard.press("Escape");
    await expect(page.locator("#graphFocusStatus")).toBeHidden({
      timeout: 5_000,
    });
    await expect(page.locator("#graphDetailCard")).toHaveCount(0);

    const dragStart = await nodePosition(page, WEBSITE);
    const neighborHome = await nodePosition(page, HANDBOOK);
    const dx = dragStart.x > box!.width / 2 ? -120 : 120;
    const dy = dragStart.y > box!.height / 2 ? -90 : 90;
    const startAbs = { x: box!.x + dragStart.x, y: box!.y + dragStart.y };
    await page.mouse.move(startAbs.x, startAbs.y);
    await page.mouse.down();
    await page.mouse.move(startAbs.x + dx, startAbs.y + dy, { steps: 8 });
    await expect
      .poll(async () => {
        const p = await nodePosition(page, HANDBOOK);
        return Math.hypot(p.x - neighborHome.x, p.y - neighborHome.y);
      })
      .toBeGreaterThan(0.4);
    const neighborDuring = await nodePosition(page, HANDBOOK);
    expect(
      Math.hypot(
        neighborDuring.x - neighborHome.x,
        neighborDuring.y - neighborHome.y,
      ),
    ).toBeGreaterThan(0.4);
    await page.mouse.up();
    await page.mouse.move(2, 2);
    await page.waitForFunction(
      () => {
        const hostEl = document
          .querySelector("foam-graph")
          ?.shadowRoot?.querySelector("foam-graph-canvas") as
          | (HTMLElement & {
              rendererScene?: {
                engine?: { raf: number | null; liveDrag?: unknown };
              };
            })
          | null;
        const hostHtml = hostEl as unknown as {
          liveDragActive?: () => boolean;
        };
        return (
          !!hostEl?.rendererScene?.engine &&
          hostEl.rendererScene.engine.raf === null &&
          !hostHtml?.liveDragActive?.()
        );
      },
      { timeout: 10_000 },
    );
    const dropped = await nodePosition(page, WEBSITE);
    expect(
      Math.hypot(dropped.x - dragStart.x, dropped.y - dragStart.y),
    ).toBeGreaterThan(60);
    const neighborBack = await nodePosition(page, HANDBOOK);
    expect(
      Math.hypot(
        neighborBack.x - neighborHome.x,
        neighborBack.y - neighborHome.y,
      ),
    ).toBeLessThan(1.5);

    await page.keyboard.press("Control+f");
    const search = page.getByRole("searchbox", { name: "Find node" });
    await expect(search).toBeFocused();
    await search.fill("Team Handbook");
    const result = page.locator('#graphFindResults [role="option"]').first();
    await expect(result).toContainText("Team Handbook");
    await result.click();
    await expect(page.locator("#graphDetailCard")).toHaveCount(0);
    await expect(page.locator("#graphFocusStatus")).toContainText(
      "Focused: Team Handbook",
    );
    await page.getByRole("button", { name: "Reset view" }).click();
    await expect(page.locator("#graphFocusStatus")).toBeHidden({
      timeout: 5_000,
    });

    await page.evaluate(() => {
      (
        window as unknown as { __vscodeMessageQueue: unknown[] }
      ).__vscodeMessageQueue = [];
    });
    await page.getByRole("button", { name: "Export as PNG" }).click();
    const exported = await page.evaluate(() => {
      const queue = (
        window as unknown as {
          __vscodeMessageQueue: Array<{
            type: string;
            payload?: { dataUrl?: string };
          }>;
        }
      ).__vscodeMessageQueue;
      return queue.find((m) => m.type === "graph.exportImage");
    });
    expect(exported?.payload?.dataUrl).toMatch(/^data:image\/png;base64,/);

    await page
      .getByRole("radiogroup", { name: /Graph shows/ })
      .getByRole("radio", { name: "Folders" })
      .click();
    await page.waitForFunction(
      () => {
        const hostEl = document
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
        const engine = hostEl?.rendererScene?.engine;
        return !!engine && !engine.entrance?.isActive && engine.raf === null;
      },
      { timeout: 10_000 },
    );
    await page
      .getByRole("radiogroup", { name: "Graph view: 2D or 3D" })
      .getByRole("radio", { name: "3D" })
      .click();
    await expect(page.locator("foam-graph-canvas-3d")).toBeVisible({
      timeout: 5_000,
    });
    await page
      .getByRole("radiogroup", { name: "Graph view: 2D or 3D" })
      .getByRole("radio", { name: "2D" })
      .click();
    await expect(page.locator("foam-graph-canvas")).toBeVisible({
      timeout: 5_000,
    });
    expect(errors).toEqual([]);
  });

  test("tag, missing and folder-hub clicks focus only with no detail panel", async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on("pageerror", (err) => errors.push(err.message));
    await openOrphan(page);
    await page.evaluate(() => {
      (
        window as unknown as { __vscodeMessageQueue: unknown[] }
      ).__vscodeMessageQueue = [];
    });
    const host = page.locator("foam-graph-canvas");
    const box = await host.boundingBox();
    expect(box).not.toBeNull();
    const chip = page.locator("#graphFocusStatus");

    const tagPos = await nodePosition(page, "planning");
    await page.mouse.click(box!.x + tagPos.x, box!.y + tagPos.y);
    await expect(page.locator("#graphDetailCard")).toHaveCount(0);
    await expect(chip).toContainText("Focused: #planning");
    expect(
      await page.evaluate(() =>
        (
          window as unknown as {
            __vscodeMessageQueue: Array<{ type: string }>;
          }
        ).__vscodeMessageQueue.some((m) => m.type === "graph.openNote"),
      ),
    ).toBe(false);

    const missingPos = await nodePosition(
      page,
      "/workspace::missing:note:style-guide",
    );
    await page.mouse.click(box!.x + missingPos.x, box!.y + missingPos.y);
    await expect(page.locator("#graphDetailCard")).toHaveCount(0);
    await expect(chip).toContainText("Focused: style-guide (missing)");
    expect(
      await page.evaluate(() =>
        (
          window as unknown as {
            __vscodeMessageQueue: Array<{ type: string }>;
          }
        ).__vscodeMessageQueue.some((m) => m.type === "graph.openNote"),
      ),
    ).toBe(false);

    await page.keyboard.press("Escape");
    await page
      .getByRole("radiogroup", { name: /Graph shows/ })
      .getByRole("radio", { name: "Folders" })
      .click();
    await expect(page.locator("#statusLine")).toHaveText(
      "25 nodes · 24 links",
      { timeout: 10_000 },
    );
    await page.waitForFunction(
      () => {
        const hostEl = document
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
        const engine = hostEl?.rendererScene?.engine;
        return !!engine && !engine.entrance?.isActive && engine.raf === null;
      },
      { timeout: 15_000 },
    );
    const folderPos = await nodePosition(page, "folder:/workspace::01_writing");
    await page.mouse.click(box!.x + folderPos.x, box!.y + folderPos.y);
    await expect(page.locator("#graphDetailCard")).toHaveCount(0);
    await expect(chip).toContainText("Focused: 01_writing");
    expect(
      await page.evaluate(() =>
        (
          window as unknown as {
            __vscodeMessageQueue: Array<{ type: string }>;
          }
        ).__vscodeMessageQueue.some((m) => m.type === "graph.openNote"),
      ),
    ).toBe(false);
    expect(errors).toEqual([]);
  });

  test("large-vault default labels degrade to a capped subset", async ({
    page,
  }) => {
    test.setTimeout(45_000);
    await page.emulateMedia({ reducedMotion: "reduce" });
    await installLabelCounter(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto(`${GRAPH_HARNESS}?fixture=large`);
    await expect(page.locator("#statusLine")).toHaveText(
      "1,035 nodes · 2,276 links",
      { timeout: 10_000 },
    );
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
      { timeout: 25_000 },
    );
    await page.waitForFunction(
      () =>
        (window as unknown as { __labelStats?: { current: number } })
          .__labelStats?.current !== 0,
      { timeout: 10_000 },
    );
    const stats = await page.evaluate(
      () =>
        (
          window as unknown as {
            __labelStats: { current: number; max: number };
          }
        ).__labelStats,
    );
    expect(stats.current).toBeGreaterThan(0);
    expect(stats.max).toBeLessThanOrEqual(64);
    expect(stats.current).toBeLessThan(100);
  });

  test("captures fresh 44-node acceptance screenshots when requested", async ({
    page,
  }) => {
    test.skip(
      process.env.FLOW_ACCEPTANCE_CAPTURE !== "1",
      "set FLOW_ACCEPTANCE_CAPTURE=1 to refresh harness screenshots",
    );
    test.setTimeout(45_000);
    fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
    await installLabelCounter(page);
    await openOrphan(page);
    await page.waitForTimeout(200);
    await page.screenshot({
      path: path.join(SCREENSHOT_DIR, "labels-44-dark.png"),
      animations: "disabled",
    });

    const darkBg = await page.evaluate(() =>
      getComputedStyle(document.documentElement)
        .getPropertyValue("--graph-bg")
        .trim(),
    );
    await page.evaluate(() => {
      for (const el of [document.documentElement, document.body]) {
        el.setAttribute("data-theme", "light");
        el.setAttribute("data-theme-preset", "flow");
        el.setAttribute("data-flow-mode", "light");
      }
      document.documentElement.style.colorScheme = "light";
      const graph = document.querySelector("foam-graph") as HTMLElement & {
        refreshTheme?: () => void;
      };
      graph.refreshTheme?.();
    });
    await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
    await expect
      .poll(() =>
        page.evaluate(() =>
          getComputedStyle(document.documentElement)
            .getPropertyValue("--graph-bg")
            .trim(),
        ),
      )
      .not.toBe(darkBg);
    await page.waitForFunction(
      () => {
        const host = document
          .querySelector("foam-graph")
          ?.shadowRoot?.querySelector("foam-graph-canvas") as
          | (HTMLElement & {
              rendererScene?: { engine?: { raf: number | null } };
            })
          | null;
        const engine = host?.rendererScene?.engine;
        return !!engine && engine.raf === null;
      },
      { timeout: 10_000 },
    );
    await page.waitForTimeout(200);
    const lightLabels = await page.evaluate(
      () =>
        (
          window as unknown as {
            __labelStats?: { current: number };
          }
        ).__labelStats?.current ?? 0,
    );
    expect(lightLabels).toBeGreaterThan(0);
    await page.screenshot({
      path: path.join(SCREENSHOT_DIR, "labels-44-light.png"),
      animations: "disabled",
    });

    await page.reload();
    await expect(page.locator("#statusLine")).toHaveText(ORPHAN_COUNTS, {
      timeout: 10_000,
    });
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
      { timeout: 15_000 },
    );
    const host = page.locator("foam-graph-canvas");
    const box = await host.boundingBox();
    expect(box).not.toBeNull();
    const target = await nodePosition(page, WEBSITE);
    await page.mouse.click(box!.x + target.x, box!.y + target.y);
    await expect(page.locator("#graphDetailCard")).toHaveCount(0);
    await expect(page.locator("#graphFocusStatus")).toContainText(
      "Focused: Website Redesign",
    );
    await page.waitForTimeout(200);
    await page.screenshot({
      path: path.join(SCREENSHOT_DIR, "node-click-44.png"),
      animations: "disabled",
    });
  });
});
