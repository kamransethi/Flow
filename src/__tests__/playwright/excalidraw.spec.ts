/**
 * Flow Drawing Panel — Playwright UX Tests
 *
 * Coverage:
 *   - Panel load and toolbar render
 *   - Save posts message with snapshot + requestId
 *   - Cancel posts cancel command
 *   - Initial data (snapshot) round-trip
 *   - Dark theme support
 *   - Error-free load (no console errors)
 *   - Accessibility: button labels
 */

import { test, expect, Page } from "@playwright/test";

const DRAWING_PAGE = "/excalidraw.html";
const LOAD_TIMEOUT = 15_000;

// ── helpers ──────────────────────────────────────────────────────────────────

async function gotoDrawing(page: Page): Promise<void> {
  await page.goto(DRAWING_PAGE);
  await page.waitForSelector(".drawing-panel-root", { timeout: LOAD_TIMEOUT });
}

async function gotoDrawingWith(
  page: Page,
  snapshot: string,
  opts: { requestId?: string; theme?: string } = {},
): Promise<void> {
  const requestId = opts.requestId ?? "pw-test-custom";
  const theme = opts.theme ?? "light";

  await page.addInitScript(
    (init) => {
      (window as any).FLOW_EXCALIDRAW_INIT = init;
    },
    { snapshot, requestId, theme },
  );
  await page.goto(DRAWING_PAGE);
  await page.waitForSelector(".drawing-panel-root", { timeout: LOAD_TIMEOUT });
}

async function getLastSave(page: Page): Promise<{
  type: string;
  snapshot?: string;
  svg?: string;
  requestId?: string;
} | null> {
  return page.evaluate(() => (window as any)._excalidrawHarness.getLastSave());
}

async function resetHarness(page: Page): Promise<void> {
  await page.evaluate(() => (window as any)._excalidrawHarness.reset());
}

// ── Load tests ───────────────────────────────────────────────────────────────

test.describe("Excalidraw Panel — Load", () => {
  test("panel loads and toolbar renders @smoke", async ({ page }) => {
    await gotoDrawing(page);

    await expect(page.locator(".ui-panel-shell-header")).toBeVisible();
    await expect(page.locator(".ui-panel-shell-name")).toContainText("Drawing");
  });

  test("no console errors on load @smoke", async ({ page }) => {
    const errors: string[] = [];
    page.on("console", (msg) => {
      if (msg.type() !== "error") return;
      // Chromium logs a 404 for the missing favicon without its URL in the text.
      if (msg.location().url.includes("favicon")) return;
      errors.push(msg.text());
    });
    page.on("pageerror", (err) => errors.push(err.message));

    await gotoDrawing(page);

    const realErrors = errors.filter(
      (e) =>
        !e.includes("favicon") &&
        !e.includes("ResizeObserver") &&
        !e.includes("wasm-unsafe-eval") &&
        !e.includes("Permissions policy violation: unload"),
    );
    expect(realErrors).toHaveLength(0);
  });

  test("Save and Cancel buttons are visible @smoke", async ({ page }) => {
    await gotoDrawing(page);

    await expect(
      page.locator("[data-slot='actions'] .ui-button-primary"),
    ).toBeVisible();
    await expect(
      page.locator("[data-slot='actions'] .ui-button-ghost"),
    ).toBeVisible();
  });
});

// ── Toolbar tests ────────────────────────────────────────────────────────────

test.describe("Excalidraw Panel — Toolbar", () => {
  test.beforeEach(async ({ page }) => {
    await gotoDrawing(page);
  });

  test("Save posts message with command, requestId, and snapshot @smoke", async ({
    page,
  }) => {
    await resetHarness(page);
    await page.click("[data-slot='actions'] .ui-button-primary");
    await expect.poll(() => getLastSave(page)).not.toBeNull();

    const save = await getLastSave(page);
    expect(save).not.toBeNull();
    expect(save!.type).toBe("excalidrawPanelSave");
    expect(save!.requestId).toBe("pw-test-001");
    expect(typeof save!.snapshot).toBe("string");
  });

  test("Cmd/Ctrl+S applies the drawing to the note", async ({ page }) => {
    await resetHarness(page);
    await page.keyboard.press("ControlOrMeta+s");
    await expect.poll(() => getLastSave(page)).not.toBeNull();
    expect((await getLastSave(page))?.type).toBe("excalidrawPanelSave");
  });

  test("Cancel posts cancel command", async ({ page }) => {
    await resetHarness(page);
    await page.click("[data-slot='actions'] .ui-button-ghost");

    const cancelled = await page.evaluate(() =>
      (window as any)._excalidrawHarness.wasCancelled(),
    );
    expect(cancelled).toBe(true);
  });
});

// ── Initial data round-trip ──────────────────────────────────────────────────

test.describe("Excalidraw Panel — Snapshot round-trip", () => {
  test("loads with empty snapshot and saves valid JSON @smoke", async ({
    page,
  }) => {
    await gotoDrawingWith(page, "");
    await page.click("[data-slot='actions'] .ui-button-primary");
    await expect.poll(() => getLastSave(page)).not.toBeNull();

    const save = await getLastSave(page);
    expect(save).not.toBeNull();

    const parsed = JSON.parse(save!.snapshot!);
    expect(parsed).toHaveProperty("type", "excalidraw");
    expect(Array.isArray(parsed.elements)).toBe(true);
  });

  test("loads with existing snapshot and preserves elements", async ({
    page,
  }) => {
    const existingSnapshot = JSON.stringify({
      type: "excalidraw",
      version: 2,
      elements: [
        {
          type: "rectangle",
          id: "test-rect-1",
          x: 100,
          y: 100,
          width: 200,
          height: 150,
          strokeColor: "#000000",
          backgroundColor: "transparent",
          fillStyle: "hachure",
          strokeWidth: 1,
          roughness: 0,
          opacity: 100,
          angle: 0,
          seed: 12345,
          version: 1,
          versionNonce: 1,
          isDeleted: false,
          boundElements: null,
          groupIds: [],
          roundness: null,
          link: null,
          locked: false,
          updated: 1,
        },
      ],
      appState: { currentItemRoughness: 0 },
    });

    await gotoDrawingWith(page, existingSnapshot, {
      requestId: "roundtrip-test",
    });
    await page.click("[data-slot='actions'] .ui-button-primary");
    await expect.poll(() => getLastSave(page)).not.toBeNull();

    const save = await getLastSave(page);
    expect(save).not.toBeNull();
    expect(save!.requestId).toBe("roundtrip-test");

    const parsed = JSON.parse(save!.snapshot!);
    const rect = parsed.elements.find(
      (el: { id: string }) => el.id === "test-rect-1",
    );
    expect(rect).toBeDefined();
    expect(rect.type).toBe("rectangle");
    expect(rect.width).toBe(200);
  });

  test("custom requestId is preserved through save", async ({ page }) => {
    await gotoDrawingWith(page, "", { requestId: "custom-req-42" });
    await page.click("[data-slot='actions'] .ui-button-primary");
    await expect.poll(() => getLastSave(page)).not.toBeNull();

    const save = await getLastSave(page);
    expect(save!.requestId).toBe("custom-req-42");
  });
});

// ── Theme support ────────────────────────────────────────────────────────────

test.describe("Excalidraw Panel — Theme", () => {
  test("dark theme sets data-theme attribute on body", async ({ page }) => {
    await gotoDrawingWith(page, "", { theme: "dark" });

    const bodyTheme = await page.evaluate(() =>
      document.body.getAttribute("data-theme"),
    );
    expect(bodyTheme).toBe("dark");
  });

  test("light theme sets data-theme attribute on body", async ({ page }) => {
    await gotoDrawingWith(page, "", { theme: "light" });

    const bodyTheme = await page.evaluate(() =>
      document.body.getAttribute("data-theme"),
    );
    expect(bodyTheme).toBe("light");
  });
});

// ── Accessibility ────────────────────────────────────────────────────────────

test.describe("Excalidraw Panel — Accessibility", () => {
  test.beforeEach(async ({ page }) => {
    await gotoDrawing(page);
  });

  test("Save button has accessible text", async ({ page }) => {
    // Embedded in a document the panel applies to the document rather than
    // saving a standalone file.
    await expect(
      page.locator("[data-slot='actions'] .ui-button-primary"),
    ).toContainText("Apply to note");
  });

  test("Cancel button has accessible text", async ({ page }) => {
    await expect(
      page.locator("[data-slot='actions'] .ui-button-ghost"),
    ).toContainText("Cancel");
  });
});
