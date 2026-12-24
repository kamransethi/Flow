/**
 * Smoke tests for the markdown editor extension.
 *
 * These run against the same harness HTML pages used by the component test suite
 * (src/__tests__/playwright/harness/) via playwright.config.ts.
 * They provide fast, focused sanity checks for the most critical user-facing
 * features without requiring a live VS Code extension host.
 *
 * Wikilinks tests  → HTTP  (http://localhost:4321/wikilinks.html)
 * Graph tests      → file:// (dist/graph.js must be built first)
 *
 * Run: npm run test:playwright:smoke
 */

import { test, expect, Page } from "@playwright/test";
import * as path from "path";

const GRAPH_HARNESS = `file://${path.resolve(
  __dirname,
  "harness/graph-harness.html",
)}`;

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

async function waitForEditor(page: Page): Promise<void> {
  await page.waitForFunction(() => (window as any).editorAPI?.isReady(), {
    timeout: 10_000,
  });
}

async function setMarkdown(page: Page, md: string): Promise<void> {
  await page.evaluate((content: string) => {
    (window as any).editorAPI.setMarkdown(content);
  }, md);
  await page.waitForTimeout(100);
}

// ---------------------------------------------------------------------------
// Wikilinks Smoke Suite (http://localhost:4321/wikilinks.html)
// ---------------------------------------------------------------------------

test.describe("@smoke Wikilinks Smoke", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto("/wikilinks.html");
    await waitForEditor(page);
  });

  test("editor initializes and is ready", async ({ page }) => {
    const editor = page.locator('[role="textbox"]');
    await expect(editor).toBeVisible();
  });

  test("valid wikilink renders with blue styling", async ({ page }) => {
    await setMarkdown(page, "Link to [[active-note]]");
    await expect(page.locator(".wikilink-valid")).toBeVisible({
      timeout: 3_000,
    });
  });

  test("broken wikilink renders with red dashed styling", async ({ page }) => {
    await setMarkdown(page, "Broken: [[missing-note]]");
    await expect(page.locator(".wikilink-broken")).toBeVisible({
      timeout: 3_000,
    });
  });

  test("valid and broken wikilinks co-exist in the same document", async ({
    page,
  }) => {
    await setMarkdown(page, "Good: [[active-note]] Bad: [[missing-note]]");
    await expect(page.locator(".wikilink-valid")).toBeVisible({
      timeout: 3_000,
    });
    await expect(page.locator(".wikilink-broken")).toBeVisible({
      timeout: 3_000,
    });
  });

  test("[[ triggers autocomplete dropdown", async ({ page }) => {
    const textbox = page.locator('[role="textbox"]');
    await textbox.click();
    await page.keyboard.type("[[");
    await expect(page.locator('[role="listbox"]')).toBeVisible({
      timeout: 3_000,
    });
  });

  test("autocomplete shows indexed notes", async ({ page }) => {
    const textbox = page.locator('[role="textbox"]');
    await textbox.click();
    await page.keyboard.type("[[");
    await expect(page.locator('[role="listbox"]')).toBeVisible({
      timeout: 3_000,
    });
    const options = page.locator('[role="option"]');
    await expect(options.first()).toBeVisible({ timeout: 2_000 });
    const count = await options.count();
    expect(count).toBeGreaterThan(0);
  });

  test("clicking wikilink fires openWikilink message", async ({ page }) => {
    await setMarkdown(page, "See [[active-note]]");
    const link = page.locator(".wikilink-valid");
    await expect(link).toBeVisible({ timeout: 3_000 });
    await page.evaluate(() => (window as any).editorAPI.clearMessages());
    await link.click();
    const popover = page.locator("#link-popover");
    await expect(popover).toBeVisible({ timeout: 1_000 });
    await popover
      .getByRole("button", { name: "Open [[active-note]]", exact: true })
      .click();
    const msg = await page.evaluate(() =>
      (window as any).editorAPI.getLastMessage(),
    );
    expect(msg).toMatchObject({ type: "openWikilink" });
  });

  test("wikilinks round-trip through markdown serializer", async ({ page }) => {
    const input = "See [[active-note]] and [[another-note]]";
    await setMarkdown(page, input);
    const output: string = await page.evaluate(() =>
      (window as any).editorAPI.getMarkdown(),
    );
    expect(output).toContain("[[active-note]]");
    expect(output).toContain("[[another-note]]");
  });

  test("malformed wikilink does not crash the editor", async ({ page }) => {
    await setMarkdown(page, "Normal text\n[[ ]] incomplete\nmore text");
    await expect(page.locator('[role="textbox"]')).toBeVisible();
  });
});

// ---------------------------------------------------------------------------
// Graph Smoke Suite (file:// graph-harness.html — needs dist/graph.js built)
// ---------------------------------------------------------------------------

test.describe("@smoke Graph Smoke", () => {
  test.beforeEach(async ({ page }) => {
    page.on("pageerror", (err) => console.error(`[PAGE ERROR] ${err.message}`));
    await page.goto(GRAPH_HARNESS);
  });

  test("graph status line shows initial node and link count", async ({
    page,
  }) => {
    await expect(page.locator("#statusLine")).toHaveText("2 nodes · 1 link", {
      timeout: 10_000,
    });
  });

  test("foam-graph element is visible", async ({ page }) => {
    await expect(page.locator("foam-graph")).toBeVisible({ timeout: 5_000 });
  });

  test("graph canvas renders with positive dimensions", async ({ page }) => {
    const canvas = page.locator("foam-graph-canvas");
    await expect(canvas).toBeVisible({ timeout: 10_000 });
    const box = await canvas.boundingBox();
    expect(box?.width).toBeGreaterThan(0);
    expect(box?.height).toBeGreaterThan(0);
  });

  test("selecting a node shows its detail card and Open note fires graph.openNote with the correct uri", async ({
    page,
  }) => {
    await expect(page.locator("#statusLine")).toHaveText("2 nodes · 1 link", {
      timeout: 10_000,
    });
    await page.evaluate(() => {
      (window as any).__vscodeMessageQueue = [];
    });
    await page.evaluate(() => {
      const g = document.querySelector("foam-graph") as HTMLElement;
      g.dispatchEvent(
        new CustomEvent("node-click", { bubbles: true, detail: "note1" }),
      );
    });
    await page
      .locator("#graphDetailCard")
      .getByRole("button", { name: "Open note" })
      .click();
    await page.waitForFunction(
      () =>
        (window as any).__vscodeMessageQueue.some(
          (m: any) => m.type === "graph.openNote",
        ),
      { timeout: 5_000 },
    );
    const msg = await page.evaluate(() =>
      (window as any).__vscodeMessageQueue.find(
        (m: any) => m.type === "graph.openNote",
      ),
    );
    expect(msg?.payload?.uri).toBe("file:///workspace/note1.md");
  });

  test("graph.update with multi-workspace nodes updates status line", async ({
    page,
  }) => {
    await expect(page.locator("#statusLine")).toHaveText("2 nodes · 1 link", {
      timeout: 10_000,
    });
    await page.evaluate(() => {
      const payload = {
        reason: "index_changed",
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

  test("graph.update with empty scope shows empty state message", async ({
    page,
  }) => {
    await expect(page.locator("#statusLine")).toHaveText("2 nodes · 1 link", {
      timeout: 10_000,
    });
    await page.evaluate(() => {
      const payload = {
        reason: "scope_changed",
        graph: { nodes: [], edges: [] },
        activeUri: null,
        emptyState: {
          title: "No notes in scope",
          description: "Open a folder.",
        },
      };
      window.dispatchEvent(
        new MessageEvent("message", {
          data: { type: "graph.update", payload },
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

  test("removing a workspace reduces the node count", async ({ page }) => {
    await expect(page.locator("#statusLine")).toHaveText("2 nodes · 1 link", {
      timeout: 10_000,
    });
    await page.evaluate(() => {
      const payload = {
        reason: "scope_changed",
        graph: {
          nodes: [
            {
              nodeId: "/ws1::only.md",
              title: "Only Note",
              kind: "resolved",
              isActive: false,
              uri: "file:///ws1/only.md",
              workspacePath: "/ws1",
            },
          ],
          edges: [],
        },
        activeUri: null,
        emptyState: null,
      };
      window.dispatchEvent(
        new MessageEvent("message", {
          data: { type: "graph.update", payload },
        }),
      );
    });
    await expect(page.locator("#statusLine")).toHaveText("1 node · 0 links", {
      timeout: 5_000,
    });
  });
});
