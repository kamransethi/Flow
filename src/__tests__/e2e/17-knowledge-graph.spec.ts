import { test, expect, type Frame, type Page } from "@playwright/test";
import { launchVSCode, waitForEditor } from "./helpers/launch";
import { startRecordPhase, recordStep, RECORD } from "./helpers/record";

/** Find the Knowledge Graph webview frame that contains the graph canvas. */
async function findGraphFrame(
  window: Page,
  timeoutMs = 40_000,
): Promise<Frame> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    for (const frame of window.frames()) {
      try {
        const isGraph = await frame.evaluate(
          () =>
            !!document.querySelector("foam-graph") ||
            !!document.querySelector(".graph-panel"),
        );
        if (isGraph) return frame;
      } catch {
        // Detached or still navigating.
      }
    }
    await window.waitForTimeout(400);
  }
  throw new Error(
    `Knowledge Graph webview frame not found within ${timeoutMs}ms`,
  );
}

test.describe("Knowledge Graph", () => {
  test("opens the panel, loads the lazy Canvas2D engine under webview CSP and focuses a search result", async () => {
    test.setTimeout(120_000);
    const session = await launchVSCode();
    try {
      const { window } = session;
      const editor = await waitForEditor(window);
      await expect(editor.locator(".tiptap.ProseMirror")).toBeVisible({
        timeout: 30_000,
      });

      await window.keyboard.press("Control+Shift+p");
      await window.waitForTimeout(400);
      await window.keyboard.type("Open knowledge graph");
      await window.waitForTimeout(400);
      await window.keyboard.press("Enter");

      if (RECORD) {
        startRecordPhase("17-knowledge-graph");
        await recordStep(400);
      }

      const graph = await findGraphFrame(window);
      await expect(graph.locator("#statusLine")).toHaveText(
        /\d[\d,]* nodes? · \d[\d,]* links?/,
        { timeout: 30_000 },
      );

      // The host injected the build-versioned engine URI, the loader injected
      // one nonce-protected script on demand and the Canvas2D canvas mounted.
      await graph.waitForFunction(
        () =>
          typeof (window as unknown as { FLOW_GRAPH_ENGINE?: unknown })
            .FLOW_GRAPH_ENGINE === "function",
        { timeout: 30_000 },
      );
      await expect
        .poll(() =>
          graph.evaluate(() => {
            const host = document
              .querySelector("foam-graph")
              ?.shadowRoot?.querySelector("foam-graph-canvas");
            const canvas = host?.shadowRoot?.querySelector<HTMLCanvasElement>(
              "canvas.graph-2d-canvas",
            );
            return canvas?.width ?? 0;
          }),
        )
        .toBeGreaterThan(0);
      const engineState = await graph.evaluate(() => {
        const win = window as unknown as {
          FLOW_GRAPH_ENGINE?: unknown;
          FLOW_GRAPH_INIT?: { engineUri?: string };
        };
        const host = document
          .querySelector("foam-graph")
          ?.shadowRoot?.querySelector("foam-graph-canvas") as
          (HTMLElement & { shadowRoot?: ShadowRoot }) | null;
        const canvas = host?.shadowRoot?.querySelector<HTMLCanvasElement>(
          "canvas.graph-2d-canvas",
        );
        return {
          factory: typeof win.FLOW_GRAPH_ENGINE,
          engineUri: win.FLOW_GRAPH_INIT?.engineUri ?? "",
          canvas2d:
            !!canvas &&
            canvas.width > 0 &&
            canvas.height > 0 &&
            canvas.getContext("2d") !== null,
          statusError:
            host?.shadowRoot?.querySelector("#engine-status")?.textContent ??
            null,
          scripts: [...document.querySelectorAll("script[src]")]
            .map((script) => (script as HTMLScriptElement).src)
            .filter((src) => src.includes("graph-engine")),
        };
      });
      expect(engineState.factory).toBe("function");
      expect(engineState.engineUri).toMatch(/graph-engine\.js\?v=/);
      expect(engineState.canvas2d).toBe(true);
      expect(engineState.statusError).toBeNull();
      expect(engineState.scripts).toHaveLength(1);

      // Search and focus still round-trip through the real panel shell.
      const search = graph.locator("#graphFindInput");
      await search.fill("sample");
      const firstResult = graph.locator(".graph-find-result").first();
      await expect(firstResult).toBeVisible({ timeout: 10_000 });
      await firstResult.click();
      await expect(graph.locator("#graphDetailCard")).toBeVisible({
        timeout: 10_000,
      });
      await expect(graph.locator("#graphFocusStatus")).toContainText(
        "Focused:",
      );
      await search.fill("");
      await graph.locator("#canvas-container").focus();
      await window.keyboard.press("Escape");
      await expect(graph.locator("#graphDetailCard")).toBeHidden({
        timeout: 10_000,
      });
      await expect(graph.locator("#graphFocusStatus")).toBeHidden({
        timeout: 10_000,
      });

      if (RECORD) {
        await recordStep(600);
      }
    } finally {
      await session.teardown("knowledge-graph");
    }
  });
});
