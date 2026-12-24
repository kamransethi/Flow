/**
 * Mermaid → Excalidraw conversion — regression test for the "Convert to
 * Drawing" bug where converted diagrams lost all text labels and their arrows
 * were not bound to shapes (moving a box left the arrow behind).
 *
 * Root cause: parseMermaidToExcalidraw() returns element *skeletons* (text is
 * a `label` prop, arrows reference shapes via `start`/`end` ids). ExcalidrawApp
 * passed those skeletons straight into initialData.elements without running
 * them through convertToExcalidrawElements(), so no bound text containers and
 * no arrow bindings were ever created.
 *
 * This spec drives the REAL compiled drawing-panel bundle (ExcalidrawApp) via
 * the harness's `mermaidSource` init path — the same code that runs inside the
 * VS Code drawing panel — converts the ARCHITECTURE.md flowchart, saves, and
 * asserts the saved scene contains:
 *   1. text elements carrying the node labels (proves text is preserved), and
 *   2. at least one arrow bound to shapes on both ends (proves connectors move
 *      with their boxes).
 *
 * Before the fix both assertions fail: zero `type:"text"` elements, and arrows
 * with null start/end bindings.
 */

import { test, expect, Page } from "@playwright/test";
import * as fs from "fs";
import * as path from "path";

const DRAWING_PAGE = "/excalidraw.html";
const LOAD_TIMEOUT = 20_000;
const CONVERT_TIMEOUT = 30_000;

/** The mermaid diagram under test — taken from the real StakeholderDocs
 * ARCHITECTURE.md, mirrored into the e2e fixtures so tests stay hermetic. */
const FIXTURE = path.resolve(
  __dirname,
  "../e2e/fixtures/architecture-mermaid.md",
);

function readFirstMermaidBlock(): string {
  // Fixtures can check out with CRLF on Windows; markdown passed to the editor uses LF.
  const md = fs.readFileSync(FIXTURE, "utf8").replace(/\r\n/g, "\n");
  const match = md.match(/```mermaid\n([\s\S]*?)```/);
  if (!match) throw new Error("No mermaid block found in fixture");
  return match[1].trimEnd();
}

interface SavedElement {
  type: string;
  text?: string;
  containerId?: string | null;
  startBinding?: { elementId: string } | null;
  endBinding?: { elementId: string } | null;
}

async function convertAndSave(page: Page): Promise<SavedElement[]> {
  const mermaidSource = readFirstMermaidBlock();

  await page.addInitScript((source) => {
    (window as any).FLOW_EXCALIDRAW_INIT = {
      snapshot: "",
      mermaidSource: source,
      requestId: "pw-mermaid-convert",
      theme: "light",
    };
  }, mermaidSource);

  await page.goto(DRAWING_PAGE);
  await page.waitForSelector(".drawing-panel-root", { timeout: LOAD_TIMEOUT });

  // Conversion overlay must appear then clear once the scene is built.
  await page
    .waitForSelector(".ui-panel-status-loading", { timeout: 2_000 })
    .catch(() => {
      // Fast conversions may finish before we observe the overlay — fine.
    });
  await page.waitForSelector(".ui-panel-status-loading", {
    state: "detached",
    timeout: CONVERT_TIMEOUT,
  });
  // The conversion must not have errored out into the fallback message.
  await expect(page.locator(".ui-panel-status-error")).toHaveCount(0);
  await page.waitForSelector(".excalidraw", { timeout: LOAD_TIMEOUT });

  await page.evaluate(() => (window as any)._excalidrawHarness.reset());
  // The canvas DOM can appear before Excalidraw hands its API to the panel;
  // a click in that window is a silent no-op (handleSave returns while
  // excalidrawAPIRef is still null). Under a parallel run that race failed
  // the test, so click until the save message arrives.
  await expect(async () => {
    await page.click("[data-slot='actions'] .ui-button-primary");
    await page.waitForFunction(
      () => !!(window as any)._excalidrawHarness.getLastSave(),
      { timeout: 5_000 },
    );
  }).toPass({ timeout: LOAD_TIMEOUT });
  const save = await page.evaluate(() =>
    (window as any)._excalidrawHarness.getLastSave(),
  );
  expect(save).not.toBeNull();
  const parsed = JSON.parse(save.snapshot);
  expect(Array.isArray(parsed.elements)).toBe(true);
  return parsed.elements as SavedElement[];
}

test.describe("Mermaid → Excalidraw conversion", () => {
  // One conversion is load (≤ LOAD_TIMEOUT) + convert (≤ CONVERT_TIMEOUT) +
  // save (≤ LOAD_TIMEOUT). The default 30 s test budget is smaller than its
  // own steps, so under a parallel run the test timed out mid-save.
  test.describe.configure({
    timeout: LOAD_TIMEOUT * 2 + CONVERT_TIMEOUT + 10_000,
  });

  test("converts and saves without any network request", async ({ page }) => {
    // Regression: the harness did not self-host Excalidraw's fonts, so every
    // export fetched them from a CDN and a stalled fetch hung the save under
    // parallel load. The extension self-hosts them (EXCALIDRAW_ASSET_PATH);
    // so must the harness.
    const origin = `http://localhost:${process.env.FLOW_PW_PORT ?? "4321"}`;
    const external: string[] = [];
    page.on("request", (req) => {
      const url = req.url();
      if (/^https?:/.test(url) && !url.startsWith(origin)) {
        external.push(url);
      }
    });
    await convertAndSave(page);
    expect(external).toEqual([]);
  });

  test("preserves node label text @smoke", async ({ page }) => {
    const elements = await convertAndSave(page);

    const textElements = elements.filter((el) => el.type === "text");
    expect(textElements.length).toBeGreaterThan(0);

    // Normalise away literal <br> tags (a mermaid-to-excalidraw quirk) and all
    // whitespace, since Excalidraw word-wraps long labels and inserts newlines
    // mid-word — neither is relevant to "did the label text survive at all".
    const normalized = textElements
      .map((el) => el.text ?? "")
      .join(" ")
      .replace(/<br\s*\/?>/gi, "")
      .replace(/\s+/g, "");

    // Labels from the ARCHITECTURE.md flowchart must survive the conversion.
    expect(normalized).toContain("Authenticateduser");
    expect(normalized).toContain("DocumentService");
    expect(normalized).toContain("FileStorageService");
  });

  test("binds arrows to their source and target shapes", async ({ page }) => {
    const elements = await convertAndSave(page);

    const arrows = elements.filter((el) => el.type === "arrow");
    expect(arrows.length).toBeGreaterThan(0);

    // At least one arrow must be bound on BOTH ends — that binding is what
    // makes the connector follow a box when it is dragged.
    const boundArrows = arrows.filter(
      (a) =>
        a.startBinding?.elementId != null && a.endBinding?.elementId != null,
    );
    expect(boundArrows.length).toBeGreaterThan(0);

    // And every binding must point at a real element in the scene.
    const ids = new Set(elements.map((el) => (el as any).id));
    for (const a of boundArrows) {
      expect(ids.has(a.startBinding!.elementId)).toBe(true);
      expect(ids.has(a.endBinding!.elementId)).toBe(true);
    }
  });

  test("bound text is attached to shape containers", async ({ page }) => {
    const elements = await convertAndSave(page);

    // convertToExcalidrawElements turns skeleton `label`s into text elements
    // whose containerId points at their parent shape. Without the fix these
    // container-bound text elements never exist.
    const boundText = elements.filter(
      (el) => el.type === "text" && el.containerId != null,
    );
    expect(boundText.length).toBeGreaterThan(0);
  });
});
