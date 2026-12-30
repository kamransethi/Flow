import { test, expect, type Page } from "@playwright/test";
import path from "path";

/**
 * Spec 221 Constellation Bloom acceptance in the real graph bundle:
 * entrance replay and reduced motion, Foam hover/focus arcs and tooltips,
 * direct node open and clear paths, alive spring drag, controls/export,
 * lazy engine loading, Folders depth mode and the large-vault layer.
 * Prerequisite: `npm run build:webview:debug`.
 */
const GRAPH_HARNESS = `file://${path.resolve(__dirname, "harness", "graph-harness.html")}`;
const BLOOM_FIXTURE = "?fixture=bloom";
const BLOOM_COUNTS = "75 nodes · 218 links";
const LARGE_COUNTS = "1,035 nodes · 2,276 links";

type Point = { x: number; y: number };
type ArcSummary = {
  isBacklink: boolean;
  color: string;
  sourceId: string;
  targetId: string;
};
type GraphSnapshot = {
  ready: boolean;
  zoom: number;
  entranceActive: boolean;
  halo: boolean;
  linkAlpha: number | null;
  minLabel: number | null;
  minReveal: number | null;
  arcs: number;
  sparks: number;
  arcSummary: ArcSummary[];
  outboundColor: string | null;
  backlinkColor: string | null;
  nodeStates: Record<string, string>;
  idle: boolean;
};

async function openFixture(
  page: Page,
  query: string,
  counts: string,
): Promise<void> {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(`${GRAPH_HARNESS}${query}`);
  await expect(page.locator("#statusLine")).toHaveText(counts, {
    timeout: 10_000,
  });
  await expect(page.locator("foam-graph-canvas")).toBeVisible();
}

async function snapshot(page: Page): Promise<GraphSnapshot> {
  return page.evaluate(() => {
    type Engine = {
      entrance?: {
        isActive: boolean;
        state: {
          linkAlpha: number;
          halo: unknown;
          nodeLabel: Map<string, number>;
          nodeReveal: Map<string, number>;
        } | null;
      };
      focusPlan?: {
        arcs: Array<{
          isBacklink: boolean;
          color: string;
          sourceId: string;
          targetId: string;
        }>;
      } | null;
      graphStates?: { nodeStates: Map<string, string> } | null;
      style?: {
        palette?: { linkActive?: string; backlink?: string };
      };
      raf: number | null;
    };
    const host = document
      .querySelector("foam-graph")
      ?.shadowRoot?.querySelector("foam-graph-canvas") as
      | (HTMLElement & {
          rendererScene?: { engine?: Engine };
          zoomPercent?: () => number;
          arcCount?: () => number;
          sparkCount?: () => number;
        })
      | null;
    const engine = host?.rendererScene?.engine;
    const state = engine?.entrance?.state;
    const valuesOf = (map: Map<string, number> | undefined) =>
      map ? [...map.values()] : [];
    const labels = valuesOf(state?.nodeLabel);
    const reveals = valuesOf(state?.nodeReveal);
    return {
      ready: !!engine,
      zoom: host?.zoomPercent?.() ?? 0,
      entranceActive: !!engine?.entrance?.isActive,
      halo: !!state?.halo,
      linkAlpha: state?.linkAlpha ?? null,
      minLabel: labels.length ? Math.min(...labels) : null,
      minReveal: reveals.length ? Math.min(...reveals) : null,
      arcs: host?.arcCount?.() ?? 0,
      sparks: host?.sparkCount?.() ?? 0,
      arcSummary:
        engine?.focusPlan?.arcs.map((arc) => ({
          isBacklink: arc.isBacklink,
          color: arc.color,
          sourceId: arc.sourceId,
          targetId: arc.targetId,
        })) ?? [],
      outboundColor: engine?.style?.palette?.linkActive ?? null,
      backlinkColor: engine?.style?.palette?.backlink ?? null,
      nodeStates: engine?.graphStates
        ? Object.fromEntries(engine.graphStates.nodeStates)
        : {},
      idle: engine?.raf === null,
    };
  });
}

async function waitForEngine(page: Page): Promise<void> {
  await page.waitForFunction(
    () => {
      const host = document
        .querySelector("foam-graph")
        ?.shadowRoot?.querySelector("foam-graph-canvas") as
        (HTMLElement & { rendererScene?: { engine?: unknown } }) | null;
      return !!host?.rendererScene?.engine;
    },
    { timeout: 10_000 },
  );
}

async function waitForSettled(page: Page, timeout = 10_000): Promise<void> {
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
    { timeout },
  );
}

async function nodePosition(page: Page, id: string): Promise<Point> {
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

async function clickNode(page: Page, id: string): Promise<void> {
  const host = page.locator("foam-graph-canvas");
  const box = await host.boundingBox();
  expect(box).not.toBeNull();
  const pos = await nodePosition(page, id);
  await page.mouse.click(box!.x + pos.x, box!.y + pos.y);
}

async function selectNote(page: Page, id: string): Promise<void> {
  await page.evaluate((nodeId) => {
    const graph = document.querySelector("foam-graph") as HTMLElement & {
      selectNote(id: string): void;
    };
    graph.selectNote(nodeId);
  }, id);
}

async function savedSettings(
  page: Page,
): Promise<
  Array<{ display?: { reducedMotion?: boolean; linkFlow?: string } }>
> {
  return page.evaluate(() => {
    const queue = (
      window as unknown as {
        __vscodeMessageQueue: Array<{
          type: string;
          payload?: {
            settings?: {
              display?: { reducedMotion?: boolean; linkFlow?: string };
            };
          };
        }>;
      }
    ).__vscodeMessageQueue;
    return queue
      .filter((m) => m.type === "graph.settingsSave")
      .map((m) => m.payload?.settings ?? {});
  });
}

test.describe("@smoke Constellation Bloom", () => {
  test("entrance starts collapsed on the busiest folder, blooms with halo/fades to fit, and Replay repeats it", async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on("pageerror", (err) => errors.push(err.message));
    await openFixture(page, BLOOM_FIXTURE, BLOOM_COUNTS);
    await waitForEngine(page);
    await page.waitForFunction(() => {
      const host = document
        .querySelector("foam-graph")
        ?.shadowRoot?.querySelector("foam-graph-canvas") as
        | (HTMLElement & {
            rendererScene?: {
              engine?: { entrance?: { isActive: boolean; state: unknown } };
            };
          })
        | null;
      return !!host?.rendererScene?.engine?.entrance?.isActive;
    });

    const early = await snapshot(page);
    expect(early.entranceActive).toBe(true);
    expect(early.zoom).toBeGreaterThan(150);
    expect(early.minLabel).toBeLessThan(0.5);
    expect(early.linkAlpha).toBeLessThan(0.8);
    expect(early.halo || early.minReveal === 0).toBe(true);
    const earlyPos = await nodePosition(
      page,
      "/workspace::projects/note-01.md",
    );
    const earlyZoom = early.zoom;

    await waitForSettled(page);
    const settled = await snapshot(page);
    expect(settled.entranceActive).toBe(false);
    expect(settled.zoom).not.toBeCloseTo(earlyZoom, 0);
    expect(settled.zoom).toBeLessThan(earlyZoom);
    const settledPos = await nodePosition(
      page,
      "/workspace::projects/note-01.md",
    );
    expect(
      Math.hypot(settledPos.x - earlyPos.x, settledPos.y - earlyPos.y),
    ).toBeGreaterThan(10);

    await page.locator("#graphReplayEntrance").click();
    await page.waitForFunction(() => {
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
    });
    await expect
      .poll(async () => (await snapshot(page)).zoom)
      .toBeGreaterThan(150);
    await waitForSettled(page);
    const replayed = await snapshot(page);
    expect(replayed.zoom).toBeCloseTo(settled.zoom, 0);
    expect(errors).toEqual([]);
  });

  test("the persisted Reduced motion toggle snaps the entrance, disables sparks and persists", async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on("pageerror", (err) => errors.push(err.message));
    await openFixture(page, BLOOM_FIXTURE, BLOOM_COUNTS);
    await waitForSettled(page);

    await page.getByRole("button", { name: "Graph settings" }).click();
    const reduced = page
      .locator("#graphSettingsSheet")
      .getByRole("checkbox", { name: /Reduced motion/ });
    await expect(reduced).toBeVisible();
    await reduced.check();
    await expect
      .poll(
        async () => (await savedSettings(page)).at(-1)?.display?.reducedMotion,
      )
      .toBe(true);
    await page.getByRole("button", { name: "Close graph settings" }).click();

    const before = await snapshot(page);
    await page.locator("#graphReplayEntrance").click();
    await expect
      .poll(async () => (await snapshot(page)).entranceActive)
      .toBe(false);
    const after = await snapshot(page);
    expect(after.entranceActive).toBe(false);
    expect(after.zoom).toBeCloseTo(before.zoom, 0);

    await selectNote(page, "/workspace::projects/note-01.md");
    await expect(page.locator("#graphDetailCard")).toHaveCount(0);
    await expect
      .poll(async () => (await snapshot(page)).arcs)
      .toBeGreaterThan(0);
    expect((await snapshot(page)).sparks).toBe(0);
    expect(errors).toEqual([]);
  });

  test("OS prefers-reduced-motion snaps the entrance and replays without animation", async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await openFixture(page, BLOOM_FIXTURE, BLOOM_COUNTS);
    await waitForEngine(page);
    await waitForSettled(page);
    const initial = await snapshot(page);
    expect(initial.entranceActive).toBe(false);
    expect(initial.zoom).toBeLessThan(200);

    await page.locator("#graphReplayEntrance").click();
    await waitForSettled(page);
    const replayed = await snapshot(page);
    expect(replayed.entranceActive).toBe(false);
    expect(replayed.zoom).toBeCloseTo(initial.zoom, 0);
  });

  test("hover lights the neighbourhood with blue outbound and amber backlink arcs, particles and a tooltip, and leave clears it", async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on("pageerror", (err) => errors.push(err.message));
    await openFixture(page, BLOOM_FIXTURE, BLOOM_COUNTS);
    await waitForSettled(page);
    expect(await snapshot(page)).toMatchObject({ arcs: 0, sparks: 0 });

    const host = page.locator("foam-graph-canvas");
    const box = await host.boundingBox();
    expect(box).not.toBeNull();
    const target = "/workspace::docs/guides/note-01.md";
    const pos = await nodePosition(page, target);
    await page.mouse.move(box!.x + pos.x, box!.y + pos.y);

    const tooltip = host.locator("#tooltip");
    await expect(tooltip).toBeVisible({ timeout: 5_000 });
    await expect(tooltip).toContainText("guides 1");
    await expect(tooltip).toContainText("docs/guides/note-01.md");

    await expect
      .poll(async () => (await snapshot(page)).arcs)
      .toBeGreaterThan(0);
    const focused = await snapshot(page);
    expect(focused.sparks).toBeGreaterThan(0);
    expect(focused.nodeStates[target]).toBe("highlighted");
    expect(focused.nodeStates["/workspace::projects/note-01.md"]).toBe(
      "lessened",
    );
    const outbound = focused.arcSummary.filter((arc) => !arc.isBacklink);
    const backlinks = focused.arcSummary.filter((arc) => arc.isBacklink);
    expect(outbound.length).toBeGreaterThan(0);
    expect(backlinks.length).toBeGreaterThan(0);
    expect(outbound[0].color).toBe(focused.outboundColor);
    expect(backlinks[0].color).toBe(focused.backlinkColor);

    await page.mouse.move(2, 2);
    await expect(tooltip).toBeHidden({ timeout: 5_000 });
    await expect.poll(async () => (await snapshot(page)).arcs).toBe(0);
    expect((await snapshot(page)).sparks).toBe(0);
    expect(errors).toEqual([]);
  });

  test("clicking a note opens it directly while focus chip, neighbourhood framing and background, Esc, Reset and F clear work", async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on("pageerror", (err) => errors.push(err.message));
    await openFixture(page, BLOOM_FIXTURE, BLOOM_COUNTS);
    await waitForSettled(page);
    const host = page.locator("foam-graph-canvas");
    const chip = page.locator("#graphFocusStatus");
    const target = "/workspace::projects/note-02.md";
    const fitZoom = (await snapshot(page)).zoom;
    await page.evaluate(() => {
      (
        window as unknown as { __vscodeMessageQueue: unknown[] }
      ).__vscodeMessageQueue = [];
    });

    await clickNode(page, target);
    await expect(page.locator("#graphDetailCard")).toHaveCount(0);
    await page.waitForFunction(
      () =>
        (
          window as unknown as {
            __vscodeMessageQueue: Array<{ type: string }>;
          }
        ).__vscodeMessageQueue.some((m) => m.type === "graph.openNote"),
      { timeout: 5_000 },
    );
    const openNote = await page.evaluate(() =>
      (
        window as unknown as {
          __vscodeMessageQueue: Array<{
            type: string;
            payload?: { uri?: string };
          }>;
        }
      ).__vscodeMessageQueue.find((m) => m.type === "graph.openNote"),
    );
    expect(openNote?.payload?.uri).toBe(
      "file:///workspace/projects/note-02.md",
    );
    await expect(chip).toBeVisible();
    await expect(chip).toContainText("Focused: projects 2");
    await expect
      .poll(async () => (await snapshot(page)).arcs)
      .toBeGreaterThan(0);
    await expect
      .poll(async () => (await snapshot(page)).sparks)
      .toBeGreaterThan(0);
    await expect
      .poll(async () => (await snapshot(page)).zoom)
      .not.toBeCloseTo(fitZoom, 0);
    expect((await snapshot(page)).nodeStates[target]).toBe("highlighted");

    await host
      .locator("canvas.graph-2d-canvas")
      .click({ position: { x: 25, y: 25 } });
    await expect(chip).toBeHidden({ timeout: 5_000 });
    await expect.poll(async () => (await snapshot(page)).arcs).toBe(0);

    await selectNote(page, target);
    await expect(chip).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(chip).toBeHidden({ timeout: 5_000 });

    await selectNote(page, target);
    await expect(chip).toBeVisible();
    await page.getByRole("button", { name: "Reset view" }).click();
    await expect(chip).toBeHidden({ timeout: 5_000 });

    await selectNote(page, target);
    await expect(chip).toBeVisible();
    const container = host.locator("#canvas-container");
    await container.focus();
    await page.keyboard.press("f");
    await expect(chip).toBeHidden({ timeout: 5_000 });
    await expect(page.locator("#graphDetailCard")).toHaveCount(0);
    expect(errors).toEqual([]);
  });

  test("alive spring drag pulls neighbours, keeps the dropped home, restores neighbours and updates fit without focusing", async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on("pageerror", (err) => errors.push(err.message));
    await openFixture(page, BLOOM_FIXTURE, BLOOM_COUNTS);
    await waitForSettled(page);
    const host = page.locator("foam-graph-canvas");
    const box = await host.boundingBox();
    expect(box).not.toBeNull();
    const draggedId = "/workspace::projects/note-01.md";
    const neighborId = "/workspace::projects/note-02.md";
    const fitZoom = (await snapshot(page)).zoom;
    const start = await nodePosition(page, draggedId);
    const neighborHome = await nodePosition(page, neighborId);
    const cx = box!.width / 2;
    const cy = box!.height / 2;
    const dx = (start.x >= cx ? 1 : -1) * 200;
    const dy = (start.y >= cy ? 1 : -1) * 140;
    const startAbs = { x: box!.x + start.x, y: box!.y + start.y };

    await page.mouse.move(startAbs.x, startAbs.y);
    await page.mouse.down();
    await page.mouse.move(startAbs.x + dx, startAbs.y + dy, { steps: 8 });
    await expect
      .poll(async () => {
        const p = await nodePosition(page, draggedId);
        return Math.hypot(p.x - start.x - dx, p.y - start.y - dy);
      })
      .toBeLessThan(12);
    const during = await nodePosition(page, draggedId);
    expect(
      Math.hypot(during.x - start.x - dx, during.y - start.y - dy),
    ).toBeLessThan(12);
    const neighborMoved = await nodePosition(page, neighborId);
    expect(
      Math.hypot(
        neighborMoved.x - neighborHome.x,
        neighborMoved.y - neighborHome.y,
      ),
    ).toBeGreaterThan(0.4);

    await page.mouse.up();
    await page.mouse.move(2, 2);
    await waitForSettled(page);
    const dropped = await nodePosition(page, draggedId);
    expect(Math.hypot(dropped.x - during.x, dropped.y - during.y)).toBeLessThan(
      9,
    );
    expect(
      Math.hypot(dropped.x - start.x, dropped.y - start.y),
    ).toBeGreaterThan(80);
    const neighborBack = await nodePosition(page, neighborId);
    expect(
      Math.hypot(
        neighborBack.x - neighborHome.x,
        neighborBack.y - neighborHome.y,
      ),
    ).toBeLessThan(1.5);
    await expect(page.locator("#graphDetailCard")).toHaveCount(0);
    await expect(page.locator("#graphFocusStatus")).toBeHidden();

    await page.getByRole("button", { name: "Fit graph to view" }).click();
    await expect
      .poll(async () => (await snapshot(page)).zoom)
      .not.toBeCloseTo(fitZoom, 0);
    expect(errors).toEqual([]);
  });

  test("toolbar zoom/Fit/Reset, search keyboard focus, Export PNG and Folders/2D/3D switches work", async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on("pageerror", (err) => errors.push(err.message));
    await openFixture(page, BLOOM_FIXTURE, BLOOM_COUNTS);
    await waitForSettled(page);
    const fitZoom = (await snapshot(page)).zoom;
    const readout = page.locator("#graphZoomReadout");

    await page.getByRole("button", { name: "Zoom in" }).click();
    await expect
      .poll(async () => (await snapshot(page)).zoom)
      .toBeGreaterThan(fitZoom);
    await expect.poll(async () => readout.textContent()).toContain("%");
    await page.getByRole("button", { name: "Fit graph to view" }).click();
    await expect
      .poll(async () => (await snapshot(page)).zoom)
      .toBeCloseTo(fitZoom, 0);

    await page.keyboard.press("Control+f");
    const search = page.getByRole("searchbox", { name: "Find node" });
    await expect(search).toBeFocused();
    await search.fill("research 1");
    const result = page.locator('#graphFindResults [role="option"]').first();
    await expect(result).toContainText("research 1");
    await result.click();
    await expect(page.locator("#graphDetailCard")).toHaveCount(0);
    await expect(page.locator("#graphFocusStatus")).toContainText(
      "Focused: research 1",
    );
    await page.getByRole("button", { name: "Reset view" }).click();
    await expect(page.locator("#graphFocusStatus")).toBeHidden();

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
    const png = Buffer.from(
      exported!.payload!.dataUrl!.split(",")[1],
      "base64",
    );
    expect(png.subarray(1, 4).toString()).toBe("PNG");
    expect(png.readUInt32BE(16)).toBeGreaterThan(0);
    expect(png.readUInt32BE(20)).toBeGreaterThan(0);

    await page
      .getByRole("radiogroup", { name: /Graph shows/ })
      .getByRole("radio", { name: "Folders" })
      .click();
    await waitForEngine(page);
    await waitForSettled(page);
    await expect(
      page.locator("foam-graph-canvas canvas.graph-2d-canvas"),
    ).toHaveCount(1);
    await page
      .getByRole("radiogroup", { name: "Graph view: 2D or 3D" })
      .getByRole("radio", { name: "3D" })
      .click();
    await expect(page.locator("foam-graph-canvas-3d")).toBeVisible({
      timeout: 5_000,
    });
    await expect(page.locator("foam-graph-canvas")).toHaveCount(0);
    await page
      .getByRole("radiogroup", { name: "Graph view: 2D or 3D" })
      .getByRole("radio", { name: "2D" })
      .click();
    await expect(page.locator("foam-graph-canvas")).toBeVisible({
      timeout: 5_000,
    });
    expect(errors).toEqual([]);
  });

  test("lazy engine bundle is injected once, cached across view switches and absent from static markup", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1000, height: 640 });
    await page.goto(`${GRAPH_HARNESS}${BLOOM_FIXTURE}`);
    await expect(page.locator("#statusLine")).toHaveText(BLOOM_COUNTS, {
      timeout: 10_000,
    });
    await waitForEngine(page);
    const loaded = await page.evaluate(() => {
      const win = window as unknown as {
        FLOW_GRAPH_ENGINE?: unknown;
        FLOW_GRAPH_INIT?: { engineUri?: string };
      };
      return {
        factory: typeof win.FLOW_GRAPH_ENGINE,
        uri: win.FLOW_GRAPH_INIT?.engineUri ?? "",
        scripts: [...document.querySelectorAll("script[src]")]
          .map((s) => (s as HTMLScriptElement).src)
          .filter((src) => src.includes("graph-engine")),
      };
    });
    expect(loaded.factory).toBe("function");
    expect(loaded.uri).toContain("graph-engine.js?v=harness");
    expect(loaded.scripts).toHaveLength(1);

    const view = page.getByRole("radiogroup", { name: "Graph view: 2D or 3D" });
    await view.getByRole("radio", { name: "3D" }).click();
    await expect(page.locator("foam-graph-canvas-3d")).toBeVisible({
      timeout: 5_000,
    });
    await view.getByRole("radio", { name: "2D" }).click();
    await expect(page.locator("foam-graph-canvas")).toBeVisible({
      timeout: 5_000,
    });
    await waitForEngine(page);
    const again = await page.evaluate(
      () =>
        [...document.querySelectorAll("script[src]")]
          .map((s) => (s as HTMLScriptElement).src)
          .filter((src) => src.includes("graph-engine")).length,
    );
    expect(again).toBe(1);
  });

  test("large neutral 1k+ vault settles, idles and caps non-focused labels at 64", async ({
    page,
  }) => {
    test.setTimeout(45_000);
    const errors: string[] = [];
    page.on("pageerror", (err) => errors.push(err.message));
    await page.addInitScript(() => {
      const stats = { max: 0, current: 0, draws: 0 };
      (window as unknown as { __labelStats: typeof stats }).__labelStats =
        stats;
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
          stats.draws++;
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
          if (stats.current > stats.max) stats.max = stats.current;
        }
        return originalFillText.apply(this, args);
      };
    });
    const started = Date.now();
    await openFixture(page, "?fixture=large", LARGE_COUNTS);
    await waitForEngine(page);
    await page.evaluate(() => {
      window.dispatchEvent(
        new MessageEvent("message", {
          data: {
            type: "graph.settingsRestore",
            payload: {
              settings: {
                version: 1,
                viewMode: "2d",
                labels: "always",
                colorBy: "directory",
                display: { reducedMotion: true },
              },
            },
          },
        }),
      );
    });
    await waitForSettled(page, 25_000);
    await page.waitForFunction(
      () =>
        (window as unknown as { __labelStats: { max: number } }).__labelStats
          .max > 0,
      { timeout: 10_000 },
    );
    const stats = await page.evaluate(
      () =>
        (window as unknown as { __labelStats: { max: number; draws: number } })
          .__labelStats,
    );
    const snap = await snapshot(page);
    expect(stats.max).toBeGreaterThan(0);
    expect(stats.max).toBeLessThanOrEqual(64);
    expect(stats.draws).toBeGreaterThan(0);
    expect(snap.idle).toBe(true);
    expect(Date.now() - started).toBeLessThan(30_000);
    expect(errors).toEqual([]);
  });
});
