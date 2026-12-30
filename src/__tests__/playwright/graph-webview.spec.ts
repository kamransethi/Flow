import { test, expect, type Page } from "@playwright/test";
import path from "path";

const GRAPH_HARNESS = `file://${path.resolve(__dirname, "harness", "graph-harness.html")}`;

test.describe("@smoke Graph Webview Adapter", () => {
  test("rendering path accepts graph.init payload and updates the status line", async ({
    page,
  }) => {
    page.on("console", (msg) => {
      console.log(`PAGE LOG [${msg.type()}]: ${msg.text()}`);
    });
    page.on("pageerror", (err) => {
      console.error(`PAGE ERROR: ${err.stack || err.message}`);
    });

    await page.goto(GRAPH_HARNESS);

    const statusLine = page.locator("#statusLine");
    await expect(statusLine).toHaveText("2 nodes · 1 link", {
      timeout: 10_000,
    });

    const queuedMessages = await page.evaluate(
      () => (window as any).__vscodeMessageQueue || [],
    );
    expect(queuedMessages.length).toBeGreaterThan(0);
    expect(
      queuedMessages.some(
        (message: { type?: string }) => message.type === "graph.refresh",
      ),
    ).toBe(true);

    const foamGraphVisible = page.locator("foam-graph");
    await expect(foamGraphVisible).toBeVisible();

    const canvas = page.locator("foam-graph-canvas");
    await expect(canvas).toBeVisible();
    const canvasBox = await canvas.boundingBox();
    expect(canvasBox).not.toBeNull();
    expect(canvasBox?.width).toBeGreaterThan(0);
    expect(canvasBox?.height).toBeGreaterThan(0);
  });

  test("a 2D engine load failure shows Retry and loads the versioned engine on retry", async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on("pageerror", (err) => errors.push(err.message));
    await page.goto(`${GRAPH_HARNESS}?engine=missing`);
    const retry = page.getByRole("button", { name: "Retry" });
    await expect(retry).toBeVisible({ timeout: 10_000 });
    await expect(page.locator(".ui-panel-status-error")).toContainText(
      "2D graph engine could not be loaded",
    );
    await expect(
      page.locator("foam-graph-canvas").locator("#engine-status"),
    ).toHaveAttribute("role", "alert");

    await page.evaluate(() => {
      (
        window as unknown as {
          FLOW_GRAPH_INIT?: { engineUri?: string };
        }
      ).FLOW_GRAPH_INIT = {
        engineUri: "../../../../dist/graph-engine.js?v=retry",
      };
    });
    await retry.click();
    await expect(page.locator("#statusLine")).toHaveText("2 nodes · 1 link", {
      timeout: 10_000,
    });
    await expect(
      page.locator("foam-graph-canvas").locator("#engine-status"),
    ).toHaveCount(0);
    expect(errors).toEqual([]);
  });

  test("multi-workspace: nodes from two workspaces both appear in the graph", async ({
    page,
  }) => {
    page.on("pageerror", (err) =>
      console.error(`PAGE ERROR: ${err.stack || err.message}`),
    );

    await page.goto(GRAPH_HARNESS);
    await expect(page.locator("#statusLine")).toHaveText("2 nodes · 1 link", {
      timeout: 10_000,
    });

    // Send an update with nodes from two different workspace paths (ws-alpha and ws-beta)
    await page.evaluate(() => {
      const payload = {
        reason: "scope_changed",
        graph: {
          nodes: [
            {
              nodeId: "/ws-alpha::README.md",
              title: "Alpha README",
              kind: "resolved",
              isActive: false,
              uri: "file:///ws-alpha/README.md",
              workspacePath: "/ws-alpha",
            },
            {
              nodeId: "/ws-beta::README.md",
              title: "Beta README",
              kind: "resolved",
              isActive: true,
              uri: "file:///ws-beta/README.md",
              workspacePath: "/ws-beta",
            },
            {
              nodeId: "/ws-alpha::notes.md",
              title: "Alpha Notes",
              kind: "resolved",
              isActive: false,
              uri: "file:///ws-alpha/notes.md",
              workspacePath: "/ws-alpha",
            },
          ],
          edges: [
            {
              edgeId: "e1",
              sourceNodeId: "/ws-alpha::README.md",
              targetNodeId: "/ws-alpha::notes.md",
              isResolved: true,
            },
          ],
        },
        activeUri: "file:///ws-beta/README.md",
        emptyState: null,
      };
      window.dispatchEvent(
        new MessageEvent("message", {
          data: { type: "graph.update", payload },
        }),
      );
    });

    await expect(page.locator("#statusLine")).toHaveText("3 nodes · 1 link", {
      timeout: 5_000,
    });
  });

  test("removing a workspace scope reduces the graph to remaining nodes", async ({
    page,
  }) => {
    page.on("pageerror", (err) =>
      console.error(`PAGE ERROR: ${err.stack || err.message}`),
    );

    await page.goto(GRAPH_HARNESS);
    await expect(page.locator("#statusLine")).toHaveText("2 nodes · 1 link", {
      timeout: 10_000,
    });

    // First expand to two workspaces
    await page.evaluate(() => {
      window.dispatchEvent(
        new MessageEvent("message", {
          data: {
            type: "graph.update",
            payload: {
              reason: "scope_changed",
              graph: {
                nodes: [
                  {
                    nodeId: "/ws1::a.md",
                    title: "A",
                    kind: "resolved",
                    isActive: false,
                    uri: "file:///ws1/a.md",
                    workspacePath: "/ws1",
                  },
                  {
                    nodeId: "/ws2::b.md",
                    title: "B",
                    kind: "resolved",
                    isActive: false,
                    uri: "file:///ws2/b.md",
                    workspacePath: "/ws2",
                  },
                ],
                edges: [],
              },
              activeUri: null,
              emptyState: null,
            },
          },
        }),
      );
    });
    await expect(page.locator("#statusLine")).toHaveText("2 nodes · 0 links", {
      timeout: 5_000,
    });

    // Now simulate removing ws2
    await page.evaluate(() => {
      window.dispatchEvent(
        new MessageEvent("message", {
          data: {
            type: "graph.update",
            payload: {
              reason: "scope_changed",
              graph: {
                nodes: [
                  {
                    nodeId: "/ws1::a.md",
                    title: "A",
                    kind: "resolved",
                    isActive: false,
                    uri: "file:///ws1/a.md",
                    workspacePath: "/ws1",
                  },
                ],
                edges: [],
              },
              activeUri: null,
              emptyState: null,
            },
          },
        }),
      );
    });
    await expect(page.locator("#statusLine")).toHaveText("1 node · 0 links", {
      timeout: 5_000,
    });
  });

  test("empty scope emits empty state title in status line", async ({
    page,
  }) => {
    page.on("pageerror", (err) =>
      console.error(`PAGE ERROR: ${err.stack || err.message}`),
    );

    await page.goto(GRAPH_HARNESS);
    await expect(page.locator("#statusLine")).toHaveText("2 nodes · 1 link", {
      timeout: 10_000,
    });

    await page.evaluate(() => {
      window.dispatchEvent(
        new MessageEvent("message", {
          data: {
            type: "graph.update",
            payload: {
              reason: "scope_changed",
              graph: { nodes: [], edges: [] },
              activeUri: null,
              emptyState: {
                title: "No notes in scope",
                description: "Open a folder.",
              },
            },
          },
        }),
      );
    });
    await expect(page.locator(".ui-panel-status-empty")).toContainText(
      "No notes in scope",
      {
        timeout: 5_000,
      },
    );
  });

  test("clicking a resolved node posts graph.openNote directly with no detail panel", async ({
    page,
  }) => {
    page.on("pageerror", (err) =>
      console.error(`PAGE ERROR: ${err.stack || err.message}`),
    );

    await page.goto(GRAPH_HARNESS);

    // Wait for the graph to finish rendering with the two seed nodes.
    await expect(page.locator("#statusLine")).toHaveText("2 nodes · 1 link", {
      timeout: 10_000,
    });

    // Clear the initial refresh message so we can detect the open-note message clearly.
    await page.evaluate(() => {
      (window as any).__vscodeMessageQueue = [];
    });

    // Dispatch a node-click CustomEvent on the foam-graph element.
    // The detail is the nodeId string — this is the contract from graph-canvas.ts.
    await page.evaluate(() => {
      const foamGraph = document.querySelector("foam-graph") as HTMLElement;
      foamGraph.dispatchEvent(
        new CustomEvent("node-click", {
          bubbles: true,
          detail: "note1",
        }),
      );
    });

    await expect(page.locator("#graphDetailCard")).toHaveCount(0);
    await page.waitForFunction(
      () =>
        (window as any).__vscodeMessageQueue.some(
          (m: any) => m.type === "graph.openNote",
        ),
      { timeout: 5_000 },
    );

    const openNoteMsg = await page.evaluate(() =>
      (window as any).__vscodeMessageQueue.find(
        (m: any) => m.type === "graph.openNote",
      ),
    );

    expect(openNoteMsg).toMatchObject({
      type: "graph.openNote",
      payload: { uri: "file:///workspace/note1.md" },
    });
    await expect(page.locator("#graphFocusStatus")).toContainText(
      "Focused: Note 1",
    );
  });

  test("toggling to 3D swaps the rendered canvas element and preserves node-click behavior", async ({
    page,
  }) => {
    page.on("pageerror", (err) =>
      console.error(`PAGE ERROR: ${err.stack || err.message}`),
    );

    await page.goto(GRAPH_HARNESS);
    await expect(page.locator("#statusLine")).toHaveText("2 nodes · 1 link", {
      timeout: 10_000,
    });

    const canvas2d = page.locator("foam-graph-canvas");
    await expect(canvas2d).toBeVisible();
    const canvas3d = page.locator("foam-graph-canvas-3d");
    await expect(canvas3d).toHaveCount(0);

    // The labelled 2D/3D segmented control on the canvas toolbar.
    const viewMode = page.getByRole("radiogroup", {
      name: "Graph view: 2D or 3D",
    });
    await expect(viewMode.getByRole("radio", { name: "2D" })).toHaveAttribute(
      "aria-checked",
      "true",
    );
    await viewMode.getByRole("radio", { name: "3D" }).click();

    await expect(canvas3d).toBeVisible({ timeout: 5_000 });
    await expect(canvas2d).toHaveCount(0);
    const canvasBox = await canvas3d.boundingBox();
    expect(canvasBox).not.toBeNull();
    expect(canvasBox?.width).toBeGreaterThan(0);
    expect(canvasBox?.height).toBeGreaterThan(0);

    // Clear the initial refresh message, then verify node-click still
    // reaches the host through the 3D canvas the same way it does in 2D.
    await page.evaluate(() => {
      (window as any).__vscodeMessageQueue = [];
    });
    await page.evaluate(() => {
      const foamGraph = document.querySelector("foam-graph") as HTMLElement;
      foamGraph.dispatchEvent(
        new CustomEvent("node-click", { bubbles: true, detail: "note1" }),
      );
    });
    await expect(page.locator("#graphDetailCard")).toHaveCount(0);
    await page.waitForFunction(
      () =>
        (window as any).__vscodeMessageQueue.some(
          (m: any) => m.type === "graph.openNote",
        ),
      { timeout: 5_000 },
    );
    const openNoteMsg = await page.evaluate(() =>
      (window as any).__vscodeMessageQueue.find(
        (m: any) => m.type === "graph.openNote",
      ),
    );
    expect(openNoteMsg).toMatchObject({
      type: "graph.openNote",
      payload: { uri: "file:///workspace/note1.md" },
    });
  });

  test("lock-change shows the focus status beside the counts and hides it on release", async ({
    page,
  }) => {
    page.on("pageerror", (err) =>
      console.error(`PAGE ERROR: ${err.stack || err.message}`),
    );

    await page.goto(GRAPH_HARNESS);
    const statusLine = page.locator("#statusLine");
    await expect(statusLine).toHaveText("2 nodes · 1 link", {
      timeout: 10_000,
    });

    await page.evaluate(() => {
      const foamGraph = document.querySelector("foam-graph") as HTMLElement;
      foamGraph.dispatchEvent(
        new CustomEvent("lock-change", {
          bubbles: true,
          detail: { locked: true, title: "My Note" },
        }),
      );
    });
    const focusStatus = page.locator("#graphFocusStatus");
    await expect(focusStatus).toHaveText("Focused: My Note · Esc to explore");
    await expect(focusStatus.locator(".codicon-target")).toHaveCount(1);
    // Counts keep their own element; the focus lock no longer overwrites them.
    await expect(statusLine).toHaveText("2 nodes · 1 link");

    await page.evaluate(() => {
      const foamGraph = document.querySelector("foam-graph") as HTMLElement;
      foamGraph.dispatchEvent(
        new CustomEvent("lock-change", {
          bubbles: true,
          detail: { locked: false },
        }),
      );
    });
    await expect(focusStatus).toBeHidden();
    await expect(statusLine).toHaveText("2 nodes · 1 link");
  });
});

// ── Spec 125 WP-B: toolbar, Find node, settings sheet, legend ───────────────

/** The harness records every message the webview posts to the host. */
type HarnessWindow = Window & {
  __vscodeMessageQueue: Array<{ type: string; payload?: { dataUrl?: string } }>;
};

test.describe("Graph panel chrome (spec 125)", () => {
  test.beforeEach(async ({ page }) => {
    page.on("pageerror", (err) =>
      console.error(`PAGE ERROR: ${err.stack || err.message}`),
    );
    await page.goto(GRAPH_HARNESS);
    await expect(page.locator("#statusLine")).toHaveText("2 nodes · 1 link", {
      timeout: 10_000,
    });
  });

  test("the canvas toolbar sits at the bottom with zoom, readout, fit and reset while export is in the header", async ({
    page,
  }) => {
    const toolbar = page.getByRole("toolbar", { name: "Graph view" });
    await expect(toolbar).toBeVisible();
    for (const name of [
      "Zoom out",
      "Zoom in",
      "Fit graph to view",
      "Reset view",
    ]) {
      await expect(toolbar.getByRole("button", { name })).toBeVisible();
    }
    await expect(toolbar.locator("#graphZoomReadout")).toBeVisible();
    const box = await toolbar.boundingBox();
    const viewport = page.viewportSize();
    expect(box && viewport).toBeTruthy();
    expect(box!.y).toBeGreaterThan(viewport!.height / 2);

    // Export posts a real PNG of the canvas to the host.
    await page.evaluate(
      () => ((window as unknown as HarnessWindow).__vscodeMessageQueue = []),
    );
    await page.getByRole("button", { name: "Export as PNG" }).click();
    const exported = await page.evaluate(() =>
      (window as unknown as HarnessWindow).__vscodeMessageQueue.find(
        (m) => m.type === "graph.exportImage",
      ),
    );
    expect(exported?.payload?.dataUrl).toMatch(/^data:image\/png;base64,/);
  });

  test("Find node filters, counts and cycles matches with Enter", async ({
    page,
  }) => {
    const find = page.getByRole("searchbox", { name: "Find node" });
    await find.fill("note");
    const count = page.locator("#graphFindCount");
    await expect(count).toHaveText("1 of 2");
    await find.press("Enter");
    await expect(count).toHaveText("2 of 2");
    await find.press("Enter");
    await expect(count).toHaveText("1 of 2");
    await find.fill("Note 2");
    await expect(count).toHaveText("1 of 1");
    await find.fill("zzz");
    await expect(count).toHaveText("No matches");
    await find.press("Escape");
    await expect(find).toHaveValue("");
    await expect(count).toHaveText("");
  });

  test("the settings sheet is collapsed by default, opens, and collapses again", async ({
    page,
  }) => {
    const sheet = page.locator("#graphSettingsSheet");
    await expect(sheet).toBeHidden();
    const toggle = page.getByRole("button", {
      name: "Graph settings",
      exact: true,
    });
    await toggle.click();
    await expect(sheet).toBeVisible();
    await expect(toggle).toHaveAttribute("aria-expanded", "true");
    for (const heading of ["Filters", "Groups", "Display"]) {
      await expect(sheet.getByRole("heading", { name: heading })).toBeVisible();
    }
    // Forces are under Advanced, closed until asked for.
    await expect(sheet.getByText("Node spacing")).toBeHidden();
    await sheet.getByRole("button", { name: "Advanced" }).click();
    await expect(sheet.getByText("Node spacing")).toBeVisible();
    await expect(
      sheet.getByRole("checkbox", { name: /Show missing notes/ }),
    ).toBeVisible();

    // The sheet floats over the canvas (spec 143): closing it does not
    // change the canvas width.
    const stage = page.locator(".graph-stage");
    const width = (await stage.boundingBox())!.width;
    await sheet.getByRole("button", { name: "Close graph settings" }).click();
    await expect(sheet).toBeHidden();
    expect((await stage.boundingBox())!.width).toBe(width);

    // Settings are sent to the host to be saved per workspace.
    await page.waitForFunction(() =>
      (window as unknown as HarnessWindow).__vscodeMessageQueue.some(
        (m) => m.type === "graph.settingsSave",
      ),
    );
  });

  test("the legend shows the canvas categories with counts", async ({
    page,
  }) => {
    const legend = page.getByRole("group", { name: "Colour legend" });
    await expect(legend).toBeVisible();
    await expect(legend.locator("li")).toHaveText(["Notes2"]);
  });

  test("Links | Folders switches to the folder tree and back, and is saved (spec 171)", async ({
    page,
  }) => {
    await page.goto(`${GRAPH_HARNESS}?fixture=folders`);
    const legend = page.getByRole("group", { name: "Colour legend" });
    await expect(legend.locator("li")).toHaveText(["Notes5", "Missing note1"], {
      timeout: 10_000,
    });
    const structure = page.getByRole("radiogroup", { name: /Graph shows/ });
    await structure.getByRole("radio", { name: "Folders" }).click();
    await expect(
      structure.getByRole("radio", { name: "Folders" }),
    ).toHaveAttribute("aria-checked", "true");
    // Root "workspace" plus docs, docs/adr, specs, specs/171; no missing note.
    await expect(legend.locator("li")).toHaveText(["Folders5", "Notes5"]);
    const lastSavedStructure = () =>
      page.evaluate(() => {
        const queue = (
          window as unknown as {
            __vscodeMessageQueue: Array<{
              type: string;
              payload?: { settings?: { structure?: string } };
            }>;
          }
        ).__vscodeMessageQueue;
        return queue
          .filter((m) => m.type === "graph.settingsSave")
          .map((m) => m.payload?.settings?.structure)
          .pop();
      });
    await expect.poll(lastSavedStructure).toBe("folders");
    await structure.getByRole("radio", { name: "Links" }).click();
    await expect(legend.locator("li")).toHaveText(["Notes5", "Missing note1"]);
  });

  test("a missing note gets one dashed coral legend row and a coral ring on the canvas (spec 130)", async ({
    page,
  }) => {
    await page.goto(`${GRAPH_HARNESS}?fixture=missing`);
    const legend = page.getByRole("group", { name: "Colour legend" });
    await expect(legend.locator("li")).toHaveText(["Notes4", "Missing note1"], {
      timeout: 10_000,
    });
    const token = await page.evaluate(() => {
      const probe = document.createElement("span");
      probe.style.color = "var(--graph-missing)";
      document.body.append(probe);
      const value = getComputedStyle(probe).color;
      probe.remove();
      return value;
    });
    const swatch = await legend
      .locator('li[data-key="missing"] .graph-swatch')
      .evaluate((el) => {
        const cs = getComputedStyle(el);
        return {
          style: cs.borderTopStyle,
          color: cs.borderTopColor,
          fill: cs.backgroundColor,
        };
      });
    expect(swatch).toEqual({
      style: "dashed",
      color: token,
      fill: "rgba(0, 0, 0, 0)",
    });

    // Missing notes are on by default and the Canvas2D canvas paints the
    // dashed coral ring and its "(missing)" label: sample the canvas for the
    // token. The 1.5px dashed ring has fewer solid pixels than the old WebGL
    // disc, so assert a small non-zero sample.
    const [r, g, b] = token.match(/\d+/g)!.map(Number);
    await expect
      .poll(
        () =>
          page.locator("foam-graph-canvas").evaluate(
            (host, rgb) => {
              const canvas = host.shadowRoot?.querySelector<HTMLCanvasElement>(
                "canvas.graph-2d-canvas",
              );
              if (!canvas || canvas.width === 0 || canvas.height === 0) {
                return 0;
              }
              const probe = document.createElement("canvas");
              probe.width = canvas.width;
              probe.height = canvas.height;
              const ctx = probe.getContext("2d");
              if (!ctx) return 0;
              ctx.drawImage(canvas, 0, 0);
              const { data } = ctx.getImageData(
                0,
                0,
                probe.width,
                probe.height,
              );
              let hits = 0;
              for (let i = 0; i < data.length; i += 4) {
                if (
                  data[i + 3] > 0 &&
                  Math.abs(data[i] - rgb[0]) < 10 &&
                  Math.abs(data[i + 1] - rgb[1]) < 10 &&
                  Math.abs(data[i + 2] - rgb[2]) < 10
                ) {
                  hits++;
                }
              }
              return hits;
            },
            [r, g, b],
          ),
        { timeout: 10_000 },
      )
      .toBeGreaterThan(4);
  });

  test("never shows zero counts while loading", async ({ page }) => {
    await page.goto(`${GRAPH_HARNESS}?delay=1`);
    await expect(page.locator(".ui-panel-status-loading")).toBeVisible();
    await expect(page.locator("#statusLine")).toBeHidden();
  });
});

test.describe("Graph explorer UX (spec 182)", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto(`${GRAPH_HARNESS}?fixture=missing`);
    await expect(page.locator("#statusLine")).toHaveText(
      "5 nodes \u00b7 6 links",
      { timeout: 10_000 },
    );
  });

  test("search lists matches, a result selects the node, and settings narrow the graph", async ({
    page,
  }) => {
    const find = page.getByRole("searchbox", { name: "Find node" });
    await find.fill("road");
    await expect(page.locator("#graphFindCount")).toHaveText("1 of 1");
    const result = page.locator('#graphFindResults [role="option"]').first();
    await expect(result).toContainText("roadmap");
    await result.click();
    await expect(page.locator("#graphDetailCard")).toHaveCount(0);
    await expect(page.locator("#graphFocusStatus")).toContainText(
      "Focused: roadmap",
    );
    await page.getByRole("button", { name: "Clear search" }).click();
    await expect(find).toHaveValue("");

    await page.getByRole("button", { name: "Graph settings" }).click();
    const sheet = page.locator("#graphSettingsSheet");
    const missing = sheet.getByRole("checkbox", {
      name: /Show missing notes/,
    });
    await missing.uncheck();
    await expect(page.locator("#statusLine")).toHaveText(
      "4 nodes \u00b7 4 links",
    );
    await missing.check();
    await expect(page.locator("#statusLine")).toHaveText(
      "5 nodes \u00b7 6 links",
    );
    await expect(page.locator("#graphFilters")).toHaveCount(0);
  });

  test("the issues tray lists missing targets and Open all issues sends the host message", async ({
    page,
  }) => {
    await page.getByRole("button", { name: /Link health issues/ }).click();
    const tray = page.locator("#graphIssuesTray");
    await expect(tray).toBeVisible();
    await expect(tray).toContainText("q3-plan");
    await expect(
      tray.getByRole("button", { name: "Fix link" }).first(),
    ).toBeVisible();
    await expect(
      tray.getByRole("button", { name: "Create note" }).first(),
    ).toBeVisible();
    await page.evaluate(
      () => ((window as unknown as HarnessWindow).__vscodeMessageQueue = []),
    );
    await tray.getByRole("button", { name: "Open all issues" }).click();
    await page.waitForFunction(() =>
      (window as unknown as HarnessWindow).__vscodeMessageQueue.some(
        (m: any) => m.type === "graph.openIssues",
      ),
    );
  });

  test("the canvas is keyboard-navigable: arrows move focus and Enter selects", async ({
    page,
  }) => {
    const container = page.locator("foam-graph-canvas #canvas-container");
    await container.focus();
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("Enter");
    await expect(page.locator("#graphDetailCard")).toHaveCount(0);
    await expect(page.locator("#graphFocusStatus")).toBeVisible();
  });
});

test.describe("Canvas2D graph (spec 221)", () => {
  async function openVault2D(page: Page): Promise<void> {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto(`${GRAPH_HARNESS}?fixture=vault`);
    await expect(page.locator("#statusLine")).toHaveText(
      "76 nodes \u00b7 184 links",
      { timeout: 10_000 },
    );
    await page.evaluate(() => {
      window.dispatchEvent(
        new MessageEvent("message", {
          data: {
            type: "graph.settingsRestore",
            payload: {
              settings: {
                version: 1,
                viewMode: "2d",
                colorBy: "directory",
                labels: "always",
              },
            },
          },
        }),
      );
    });
    await expect(page.locator("foam-graph-canvas")).toBeVisible({
      timeout: 5_000,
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
      { timeout: 8_000 },
    );
  }

  test("2D overview uses real workspace folders, Canvas2D surfaces and labels", async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on("pageerror", (err) => errors.push(err.message));
    await openVault2D(page);
    const host = page.locator("foam-graph-canvas");
    const surfaces = await host.evaluate((el) => {
      const root = (el as HTMLElement).shadowRoot!;
      const canvas = root.querySelector<HTMLCanvasElement>(
        "canvas.graph-2d-canvas",
      );
      const labels = root.querySelector<HTMLCanvasElement>(
        "canvas.graph-2d-labels",
      );
      return {
        canvas2d:
          !!canvas &&
          canvas.width > 0 &&
          canvas.height > 0 &&
          canvas.getContext("2d") !== null,
        labels:
          !!labels &&
          labels.width > 0 &&
          labels.height > 0 &&
          labels.getContext("2d") !== null,
      };
    });
    expect(surfaces).toEqual({ canvas2d: true, labels: true });
    const legend = await page
      .getByRole("group", { name: "Colour legend" })
      .textContent();
    expect(legend).toContain("docs/guides/");
    expect(legend).toContain("docs/specs/");
    expect(legend).toContain("projects/");
    expect(legend).toContain("Other folders");
    expect(legend).toContain("Tags");
    expect(legend).toContain("Missing note");
    const positions = await host.evaluate((el) => {
      const canvas = el as HTMLElement & {
        nodeScreenPosition(id: string): { x: number; y: number } | null;
      };
      return {
        note: canvas.nodeScreenPosition("/workspace::docs/guides/note-02.md"),
        tag: canvas.nodeScreenPosition("design"),
        missing: canvas.nodeScreenPosition("/workspace::missing:note:q3-plan"),
      };
    });
    expect(positions.note).not.toBeNull();
    expect(positions.tag).not.toBeNull();
    expect(positions.missing).not.toBeNull();
    expect(errors).toEqual([]);
  });

  test("hover tooltip, click focus arcs/sparks, direct open and background clear work in 2D", async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on("pageerror", (err) => errors.push(err.message));
    await openVault2D(page);
    const host = page.locator("foam-graph-canvas");
    const box = await host.boundingBox();
    expect(box).not.toBeNull();
    const pos = await host.evaluate((el) => {
      const canvas = el as HTMLElement & {
        nodeScreenPosition(id: string): { x: number; y: number } | null;
      };
      return canvas.nodeScreenPosition("/workspace::docs/guides/note-02.md");
    });
    expect(pos).not.toBeNull();
    await page.mouse.move(box!.x + pos!.x, box!.y + pos!.y);
    const tooltip = host.locator("#tooltip");
    await expect(tooltip).toBeVisible({ timeout: 5_000 });
    await expect(tooltip).toContainText("guides 2");
    await expect(tooltip).toContainText("docs/guides/note-02.md");

    await page.evaluate(() => {
      (
        window as unknown as { __vscodeMessageQueue: unknown[] }
      ).__vscodeMessageQueue = [];
    });
    await page.mouse.click(box!.x + pos!.x, box!.y + pos!.y);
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
      "file:///workspace/docs/guides/note-02.md",
    );
    const focusCounts = async () =>
      host.evaluate((el) => {
        const canvas = el as HTMLElement & {
          arcCount(): number;
          sparkCount(): number;
        };
        return { arcs: canvas.arcCount(), sparks: canvas.sparkCount() };
      });
    await expect
      .poll(async () => (await focusCounts()).arcs)
      .toBeGreaterThan(0);
    expect((await focusCounts()).sparks).toBeGreaterThan(0);
    await expect(page.locator("#graphFocusStatus")).toBeVisible();

    await page.mouse.click(box!.x + 18, box!.y + 18);
    await expect(page.locator("#graphFocusStatus")).toBeHidden({
      timeout: 5_000,
    });
    expect(errors).toEqual([]);
  });

  test("2D keyboard focus shows the tooltip and Enter selects through the shell", async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on("pageerror", (err) => errors.push(err.message));
    await openVault2D(page);
    const host = page.locator("foam-graph-canvas");
    const container = host.locator("#canvas-container");
    await container.focus();
    await page.keyboard.press("ArrowRight");
    const tooltip = host.locator("#tooltip");
    await expect(tooltip).toBeVisible({ timeout: 5_000 });
    await expect(tooltip).not.toBeEmpty();
    await page.keyboard.press("Enter");
    await expect(page.locator("#graphDetailCard")).toHaveCount(0);
    await expect(page.locator("#graphFocusStatus")).toBeVisible({
      timeout: 5_000,
    });
    expect(errors).toEqual([]);
  });

  test("follows the active Flow preset in dark mode and refreshes graph colors", async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on("pageerror", (err) => errors.push(err.message));
    await openVault2D(page);
    const before = await page.evaluate(() =>
      getComputedStyle(document.documentElement)
        .getPropertyValue("--graph-node")
        .trim(),
    );
    await page.evaluate(() => {
      window.dispatchEvent(
        new MessageEvent("message", {
          data: {
            type: "flow.themeUpdate",
            theme: "light",
            preset: "rose-lumiere",
          },
        }),
      );
    });
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
    await expect(page.locator("html")).toHaveAttribute(
      "data-theme-preset",
      "rose-lumiere",
    );
    await expect(page.locator("body")).toHaveAttribute("data-theme", "dark");
    const after = await page.evaluate(() =>
      getComputedStyle(document.documentElement)
        .getPropertyValue("--graph-node")
        .trim(),
    );
    expect(after).not.toBe(before);
    expect(errors).toEqual([]);
  });
});

test.describe("Cinematic 3D graph (spec 183)", () => {
  async function openVault3D(page: any): Promise<void> {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto(`${GRAPH_HARNESS}?fixture=vault`);
    await expect(page.locator("#statusLine")).toHaveText(
      "76 nodes \u00b7 184 links",
      {
        timeout: 10_000,
      },
    );
    await page.evaluate(() => {
      window.dispatchEvent(
        new MessageEvent("message", {
          data: {
            type: "graph.settingsRestore",
            payload: {
              settings: {
                version: 1,
                viewMode: "3d",
                colorBy: "directory",
                autoOrbit: false,
                labels: "zoom",
              },
            },
          },
        }),
      );
    });
    await expect(page.locator("foam-graph-canvas-3d")).toBeVisible({
      timeout: 5_000,
    });
    // Wait for the opening dolly to finish so pointer picking is active.
    await page.waitForFunction(
      () => {
        const canvas = document
          .querySelector("foam-graph")
          ?.shadowRoot?.querySelector("foam-graph-canvas-3d") as
          | (HTMLElement & {
              rendererScene?: {
                cam?: { flight?: unknown; controls?: { enabled?: boolean } };
              };
            })
          | null;
        const cam = canvas?.rendererScene?.cam;
        return !!cam && !cam.flight && cam.controls?.enabled !== false;
      },
      { timeout: 10_000 },
    );
  }

  test("3D overview uses real workspace folders, tag hubs and missing notes", async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on("pageerror", (err) => errors.push(err.message));
    await openVault3D(page);
    const canvas = page.locator("foam-graph-canvas-3d");
    const labels = canvas.locator(".cluster-label");
    const texts = (await labels.allTextContents()).map((t) => t.trim());
    for (const folder of [
      "docs/guides",
      "docs/specs",
      "projects",
      "journal",
      "research",
      "people",
      "meetings",
      "release-notes",
      "Other folders",
    ]) {
      expect(texts).toContain(folder);
    }
    expect(texts).not.toContain("architecture");
    const legend = await page
      .getByRole("group", { name: "Colour legend" })
      .textContent();
    expect(legend).toContain("docs/guides/");
    expect(legend).toContain("Tags");
    expect(legend).toContain("Missing note");
    expect(errors).toEqual([]);
  });

  test("hover tooltip, keyboard focus and Escape release work in 3D with no detail panel", async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on("pageerror", (err) => errors.push(err.message));
    await openVault3D(page);
    const canvas = page.locator("foam-graph-canvas-3d");
    await page.mouse.move(605, 200);
    const tooltip = canvas.locator("#tooltip");
    await expect(tooltip).toBeVisible();
    await expect(tooltip).toContainText("people");

    const container = canvas.locator("#canvas-container-3d");
    await container.focus();
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("Enter");
    await expect(page.locator("#graphDetailCard")).toHaveCount(0);
    await expect(page.locator("#graphFocusStatus")).toContainText("Focused:");
    await page.keyboard.press("Escape");
    await expect(page.locator("#graphFocusStatus")).toBeHidden({
      timeout: 5_000,
    });
    expect(errors).toEqual([]);
  });

  test("search focuses a real note and a tag node, and Auto-orbit is in Graph settings", async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on("pageerror", (err) => errors.push(err.message));
    await openVault3D(page);
    await page.locator("#graphSettingsToggle").click();
    await expect(page.getByText("Auto-orbit in 3D overview")).toBeVisible();
    await page.locator("#graphSettingsToggle").click();

    const search = page.locator("#graphFindInput");
    await search.fill("projects 1");
    await expect(page.locator(".graph-find-result").first()).toBeVisible();
    await page.locator(".graph-find-result").first().click();
    await expect(page.locator("#graphDetailCard")).toHaveCount(0);
    await expect(page.locator("#graphFocusStatus")).toContainText(
      "Focused: projects 1",
    );
    await page.keyboard.press("Escape");
    await expect(page.locator("#graphFocusStatus")).toBeHidden({
      timeout: 5_000,
    });

    await page.locator("#graphFindClear").click();
    await search.fill("#design");
    await expect(page.locator(".graph-find-result").first()).toBeVisible();
    await page.locator(".graph-find-result").first().click();
    await expect(page.locator("#graphFocusStatus")).toContainText(
      "Focused: #design",
    );
    await expect(
      page.locator("foam-graph-canvas-3d").locator("#tooltip"),
    ).toBeHidden();
    expect(errors).toEqual([]);
  });
});
