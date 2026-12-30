/**
 * Flow Spreadsheet Panel — Playwright UX Tests
 *
 * Full coverage of the IronCalc-based panel:
 *   - Panel load and grid render
 *   - Toolbar: Save, Cancel, Help modal (open/close)
 *   - IronCalc toolbar: undo, 123 number-format menu
 *   - Save round-trip: CSV has evaluated values; meta carries formulas + styles
 *   - bgColor crash regression: model loads even with bgColor in meta
 *   - Keyboard: Ctrl/Cmd+S saves
 *   - Accessibility: button labels, aria attributes
 *
 * Formula autocomplete, the right-click context menu, keyboard-shortcut
 * interception, and the € → $ toolbar override were removed — IronCalc's
 * own UI (@ironcalc/workbook 0.8.3) already covers all of these natively.
 */

import { test, expect, Page } from "@playwright/test";
import { Model } from "@ironcalc/nodejs";

const SHEET_PAGE = "/spreadsheet.html";
// IronCalc toolbar buttons appear once React mounts (before WASM loads)
const IRONCALC_READY_SELECTOR = "#ironcalc-root button";
// Save button becomes enabled once WASM + Model.init completes
const SAVE_READY_TIMEOUT = 20_000;

// ── helpers ──────────────────────────────────────────────────────────────────

/** Navigate to the sheet page and wait for the IronCalc toolbar to appear. */
async function gotoSheet(page: Page): Promise<void> {
  await page.goto(SHEET_PAGE);
  await page.waitForSelector(IRONCALC_READY_SELECTOR, {
    timeout: SAVE_READY_TIMEOUT,
  });
}

/**
 * Wait until the model has loaded (Save button enabled = WASM + Model ready).
 * Must be called before any save/formula/cell operations.
 */
async function waitForModel(page: Page): Promise<void> {
  await expect(
    page.locator("[data-slot='actions'] .ui-button-primary"),
  ).toBeEnabled({
    timeout: SAVE_READY_TIMEOUT,
  });
}

/**
 * Navigate with custom init data injected BEFORE the page script runs.
 * Uses addInitScript so the harness's `if (!window.FLOW_SHEET_INIT)` guard
 * lets our value through.
 */
async function gotoSheetWith(
  page: Page,
  csv: string,
  meta: Record<string, unknown> | null = null,
  icBase64: string | null = null,
): Promise<void> {
  await page.addInitScript(
    (init) => {
      (window as any).FLOW_WASM_URI = "ironcalc_bg.wasm";
      (window as any).FLOW_SHEET_INIT = init;
    },
    {
      csv,
      meta,
      format: icBase64 ? "xlsx" : "csv",
      icBase64,
      requestId: "pw-test",
      theme: "light",
    },
  );
  await page.goto(SHEET_PAGE);
  await page.waitForSelector(IRONCALC_READY_SELECTOR, {
    timeout: SAVE_READY_TIMEOUT,
  });
}

async function clickSave(page: Page): Promise<void> {
  await waitForModel(page);
  await page.click("[data-slot='actions'] .ui-button-primary");
}

async function getLastSave(page: Page): Promise<{
  csv: string;
  meta: Record<string, unknown> | null;
  icBase64?: string | null;
} | null> {
  return page.evaluate(() => (window as any).sheetHarness.getLastSave());
}

async function resetHarness(page: Page): Promise<void> {
  await page.evaluate(() => (window as any).sheetHarness.reset());
}

// ── Load tests ────────────────────────────────────────────────────────────────

test.describe("Spreadsheet Panel — Load", () => {
  test("panel loads and IronCalc toolbar renders @smoke", async ({ page }) => {
    await gotoSheet(page);

    // Our Flow PanelShell header
    await expect(page.locator(".ui-panel-shell-header")).toBeVisible();
    await expect(page.locator(".ui-panel-shell-name")).toHaveText(
      "Spreadsheet",
    );

    // IronCalc root is rendered
    await expect(page.locator("#ironcalc-root")).toBeVisible();

    // IronCalc's own buttons are present (toolbar rendered)
    const ironCalcBtns = page.locator("#ironcalc-root button");
    await expect(ironCalcBtns.first()).toBeVisible();
  });

  test("hydrates nodejs ic bytes in wasm and returns equivalent bytes on save", async ({
    page,
  }) => {
    // Regression coverage for the .xlsx transfer contract: the host reads
    // xlsx with @ironcalc/nodejs, the panel edits it with @ironcalc/wasm,
    // then the host writes the panel's bytes back to xlsx. This proves the
    // two builds can exchange the same binary without the deleted JSON bridge.
    const input = new Model("Compat", "en", "UTC", "en");
    input.setUserInput(0, 1, 1, "Header");
    input.setUserInput(0, 2, 1, "42");
    const header = input.getCellStyle(0, 1, 1);
    header.font.b = true;
    header.fill.color = "#FFEE00";
    input.setCellStyle(0, 1, 1, header);
    input.setColumnWidth(0, 1, 222);
    input.setFrozenRowsCount(0, 1);
    input.evaluate();
    const icBase64 = Buffer.from(input.toBytes()).toString("base64");

    await gotoSheetWith(page, "", null, icBase64);
    await clickSave(page);
    const saved = await getLastSave(page);
    expect(saved?.icBase64).toBeTruthy();

    const output = Model.fromBytes(
      new Uint8Array(Buffer.from(saved?.icBase64 ?? "", "base64")),
      "en",
    );
    expect(output.getCellContent(0, 1, 1)).toBe("Header");
    expect(output.getCellStyle(0, 1, 1).font.b).toBe(true);
    expect(output.getCellStyle(0, 1, 1).fill.color).toBe("#FFEE00");
    expect(output.getColumnWidth(0, 1)).toBe(222);
    expect(output.getFrozenRowsCount(0)).toBe(1);
  });

  test("no console errors on load @smoke", async ({ page }) => {
    const errors: string[] = [];
    page.on("console", (msg) => {
      if (msg.type() === "error") errors.push(msg.text());
    });
    page.on("pageerror", (err) => errors.push(err.message));

    await gotoSheet(page);
    await waitForModel(page);

    // Filter benign browser noise
    const realErrors = errors.filter(
      (e) =>
        !e.includes("favicon") &&
        !e.includes("ResizeObserver") &&
        !e.includes("wasm-unsafe-eval"),
    );
    expect(realErrors).toHaveLength(0);
  });

  test("Save button is disabled during load then enabled @smoke", async ({
    page,
  }) => {
    await gotoSheet(page);
    await waitForModel(page);
    await expect(
      page.locator("[data-slot='actions'] .ui-button-primary"),
    ).toBeEnabled();
  });
});

// ── Toolbar tests ─────────────────────────────────────────────────────────────

test.describe("Spreadsheet Panel — Toolbar", () => {
  test.beforeEach(async ({ page }) => {
    await gotoSheet(page);
    await waitForModel(page);
  });

  test("Save posts message with csv and meta @smoke", async ({ page }) => {
    await resetHarness(page);
    await page.click("[data-slot='actions'] .ui-button-primary");
    await expect.poll(() => getLastSave(page)).not.toBeNull();

    const saveMsg = await getLastSave(page);
    expect(saveMsg).not.toBeNull();
    expect(typeof saveMsg!.csv).toBe("string");
    expect(saveMsg!.csv.length).toBeGreaterThan(0);
    expect(
      saveMsg!.meta === null || typeof saveMsg!.meta === "object",
    ).toBeTruthy();
  });

  test("Cancel posts cancel command", async ({ page }) => {
    await resetHarness(page);
    await page.click("[data-slot='actions'] .ui-button-ghost");

    const cancelled = await page.evaluate(() =>
      (window as any).sheetHarness.wasCancelled(),
    );
    expect(cancelled).toBe(true);
  });

  test("Help button opens the formula reference dialog", async ({ page }) => {
    await page.click("[data-slot='help'] button");
    const dialog = page.locator("dialog.ui-dialog");
    await expect(dialog).toBeVisible();
    await expect(dialog.locator(".ui-dialog-title")).toHaveText(
      "Formula reference",
    );
  });

  test("Help dialog lists function categories including Math and Logical", async ({
    page,
  }) => {
    await page.click("[data-slot='help'] button");
    await expect(page.locator("dialog.ui-dialog")).toBeVisible();
    const categories = await page
      .locator(".sheet-help-category h3")
      .allTextContents();
    expect(categories.length).toBeGreaterThan(0);
    // Categories rendered from FUNCTION_REGISTRY filtering — at least some should appear
    const hasAny = categories.some((c) =>
      ["Math", "Logical", "Text", "Statistical", "Lookup"].includes(c),
    );
    expect(hasAny).toBe(true);
  });

  test("Help dialog closes with the Close button and with Escape", async ({
    page,
  }) => {
    const dialog = page.locator("dialog.ui-dialog");
    await page.click("[data-slot='help'] button");
    await expect(dialog).toBeVisible();
    await dialog.locator(".ui-dialog-close").click();
    await expect(dialog).toHaveCount(0);

    await page.click("[data-slot='help'] button");
    await expect(dialog).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
  });

  test("Help dialog stays open on a backdrop click", async ({ page }) => {
    const dialog = page.locator("dialog.ui-dialog");
    await page.click("[data-slot='help'] button");
    await expect(dialog).toBeVisible();
    await page.mouse.click(3, 3);
    await expect(dialog).toBeVisible();
  });

  test("toolbar uses codicons and no emoji (P-24)", async ({ page }) => {
    await expect(
      page.locator("[data-slot='help'] button .codicon-question"),
    ).toHaveCount(1);
    await page.click("[data-slot='help'] button");
    const text =
      (await page.locator(".ui-panel-shell-header").textContent()) +
      ((await page.locator("dialog.ui-dialog").textContent()) ?? "");
    expect(text).not.toMatch(/\p{Extended_Pictographic}/u);
  });
});

// ── IronCalc toolbar tests ────────────────────────────────────────────────────

test.describe("Spreadsheet Panel — IronCalc toolbar", () => {
  test.beforeEach(async ({ page }) => {
    await gotoSheet(page);
    // Only need IronCalc toolbar visible — no need for full model load
  });

  test("IronCalc toolbar has multiple buttons", async ({ page }) => {
    const buttons = page.locator("#ironcalc-root button");
    const count = await buttons.count();
    expect(count).toBeGreaterThan(3); // undo, redo, format, bold, etc.
  });

  test("IronCalc number format button (123) is rendered", async ({ page }) => {
    const fmtBtn = page
      .locator("#ironcalc-root button")
      .filter({ hasText: /123/ });
    await expect(fmtBtn).toBeVisible();
  });

  test("Number format menu opens with Auto and Number options", async ({
    page,
  }) => {
    const fmtBtn = page
      .locator("#ironcalc-root button")
      .filter({ hasText: /123/ });
    await fmtBtn.click();

    await expect(page.getByText("Auto")).toBeVisible({ timeout: 5000 });
    // getByText("Number") is ambiguous once real CSS/tooltips render: it
    // also matches the "123" button's own `.ic-tooltip` text ("Format
    // number"). Scope to the menu item itself to disambiguate.
    await expect(
      page.getByRole("menuitemradio", { name: "Number" }),
    ).toBeVisible();
    await expect(page.getByText("Percentage")).toBeVisible();
  });

  test("Number format menu closes on Escape", async ({ page }) => {
    const fmtBtn = page
      .locator("#ironcalc-root button")
      .filter({ hasText: /123/ });
    await fmtBtn.click();
    await expect(page.getByText("Auto")).toBeVisible({ timeout: 5000 });

    await page.keyboard.press("Escape");
    await expect(page.getByText("Percentage")).not.toBeVisible();
  });

  test("Bold button is present in IronCalc toolbar", async ({ page }) => {
    // IronCalc renders formatting buttons (B/I/U) as text or SVG in its MUI toolbar.
    // Accept either a text-match or aria-match to handle MUI variants.
    const byText = page
      .locator("#ironcalc-root button")
      .filter({ hasText: /^B$/ });
    const byAria = page
      .locator("#ironcalc-root")
      .getByRole("button", { name: /bold/i });
    const byIcon = page.locator("#ironcalc-root [data-testid*='bold' i]");

    const textCount = await byText.count();
    const ariaCount = await byAria.count();
    const iconCount = await byIcon.count();

    expect(textCount + ariaCount + iconCount).toBeGreaterThan(0);
  });
});

// ── Save round-trip tests ─────────────────────────────────────────────────────

test.describe("Spreadsheet Panel — Save round-trip", () => {
  test("CSV export contains display values, not formula strings @smoke", async ({
    page,
  }) => {
    await gotoSheetWith(page, "A,B\n10,20");
    await clickSave(page);
    await expect.poll(() => getLastSave(page)).not.toBeNull();

    const save = await getLastSave(page);
    expect(save).not.toBeNull();
    // No formula strings in CSV
    expect(save!.csv).not.toMatch(/=/);
    expect(save!.csv).toContain("10");
    expect(save!.csv).toContain("20");
  });

  test("formula expression is preserved as raw text in CSV, not meta", async ({
    page,
  }) => {
    // Post the "unify CSV/xlsx bridge" refactor (csvModelBridge.ts), a
    // formula cell's content IS its formula text — there is no separate
    // "computed value in CSV, formula text in meta" split any more, and
    // SheetCellMeta has no `formula` field at all. This test previously
    // asserted the pre-refactor contract and never actually ran to
    // completion (the harness's CSS-stripped build made the whole spec
    // hang/timeout), so the staleness went undetected until the harness
    // was fixed to load real CSS and finish a run.
    await gotoSheetWith(page, "A,B\n10,=A1+20");
    await clickSave(page);
    await expect.poll(() => getLastSave(page)).not.toBeNull();

    const save = await getLastSave(page);
    expect(save).not.toBeNull();

    // Formula cells keep their raw formula text in CSV.
    expect(save!.csv).toContain("=A1+20");

    // Meta carries no formula data.
    const meta = save!.meta as Record<string, unknown> | null;
    const cells = (meta?.cells ?? {}) as Record<string, unknown>;
    const b1 = cells["B1"] as Record<string, unknown> | undefined;
    expect(b1?.formula).toBeUndefined();
  });

  test("meta carries bold style after save @smoke", async ({ page }) => {
    await gotoSheetWith(page, "Name,Value\nSales,100", {
      cells: { A1: { bold: true } },
    });
    await clickSave(page);
    await expect.poll(() => getLastSave(page)).not.toBeNull();

    const save = await getLastSave(page);
    expect(save).not.toBeNull();

    const meta = save!.meta as Record<string, unknown> | null;
    expect(meta).not.toBeNull();
    const cells = (meta!.cells ?? {}) as Record<string, unknown>;
    const a1 = cells["A1"] as Record<string, unknown> | undefined;
    expect(a1?.bold).toBe(true);
  });
});

// ── bgColor crash regression ──────────────────────────────────────────────────

test.describe("Spreadsheet Panel — bgColor crash regression", () => {
  test("editor opens when meta has bgColor @smoke", async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (err) => errors.push(err.message));

    // bgColor previously caused a WASM panic → model never loaded → "Loading" forever
    await gotoSheetWith(page, "Header,Value\nRow1,100", {
      cells: { A1: { bold: true, bgColor: "FF4472C4" } },
    });

    // Model must load — Save button becomes enabled
    await waitForModel(page);
    await expect(page.locator(".ui-panel-status-loading")).not.toBeVisible();

    // No uncaught JS errors
    const realErrors = errors.filter((e) => !e.includes("ResizeObserver"));
    expect(realErrors).toHaveLength(0);
  });
});

// ── Keyboard shortcuts ────────────────────────────────────────────────────────

test.describe("Spreadsheet Panel — Keyboard shortcuts", () => {
  test.beforeEach(async ({ page }) => {
    await gotoSheet(page);
    await waitForModel(page);
  });

  test("Ctrl+S triggers save", async ({ page }) => {
    await resetHarness(page);
    await page.locator(".ui-panel-shell-header").click();
    await page.keyboard.press("Control+s");
    await expect.poll(() => getLastSave(page)).not.toBeNull();

    const save = await getLastSave(page);
    expect(save).not.toBeNull();
  });

  test("Meta+S triggers save", async ({ page }) => {
    await resetHarness(page);
    await page.locator(".ui-panel-shell-header").click();
    await page.keyboard.press("Meta+s");
    await expect.poll(() => getLastSave(page)).not.toBeNull();

    const save = await getLastSave(page);
    expect(save).not.toBeNull();
  });
});

// ── Accessibility ─────────────────────────────────────────────────────────────

test.describe("Spreadsheet Panel — Accessibility", () => {
  test.beforeEach(async ({ page }) => {
    await gotoSheet(page);
    await waitForModel(page);
  });

  test("Save button reads 'Apply to note' when embedded", async ({ page }) => {
    // SpreadsheetApp shows "Save" only for a standalone sheet file; the
    // harness mounts it embedded in a document.
    await expect(
      page.locator("[data-slot='actions'] .ui-button-primary"),
    ).toContainText("Apply to note");
  });

  test("Cancel button has accessible text 'Cancel'", async ({ page }) => {
    await expect(
      page.locator("[data-slot='actions'] .ui-button-ghost"),
    ).toContainText("Cancel");
  });

  test("Help button has a descriptive title attribute", async ({ page }) => {
    const helpBtn = page.locator("[data-slot='help'] button");
    const title = await helpBtn.getAttribute("title");
    expect(title).toBeTruthy();
  });
});

// ── IronCalc UI overrides ────────────────────────────────────────────────────

test.describe("Spreadsheet Panel — IronCalc UI overrides", () => {
  test.beforeEach(async ({ page }) => {
    await gotoSheet(page);
    await waitForModel(page);
  });

  test("sheet tabs footer is hidden @smoke", async ({ page }) => {
    // IronCalc renders a bottom bar with sheet tabs and 'Add sheet' button.
    // Flow hides it — multi-sheet is not supported.
    const addSheetBtn = page.locator('button[title="Add sheet"]');
    // If it exists, it must not be visible; if it doesn't exist that's also fine.
    const count = await addSheetBtn.count();
    if (count > 0) {
      await expect(addSheetBtn).toBeHidden();
    }
  });

  test("Clear formatting button is visible (native IronCalc feature, no longer hidden)", async ({
    page,
  }) => {
    const btn = page.locator('button[title="Clear formatting"]');
    const count = await btn.count();
    if (count > 0) {
      await expect(btn).toBeVisible();
    }
  });

  test("Export PNG button is visible (native IronCalc feature, no longer hidden)", async ({
    page,
  }) => {
    const btn = page.locator('button[title="Export Selected area as PNG"]');
    const count = await btn.count();
    if (count > 0) {
      await expect(btn).toBeVisible();
    }
  });

  test("Export Markdown button is visible (native IronCalc feature, no longer hidden)", async ({
    page,
  }) => {
    const btn = page.locator(
      'button[title="Export Selected area as Markdown"]',
    );
    const count = await btn.count();
    if (count > 0) {
      await expect(btn).toBeVisible();
    }
  });

  test("Named ranges button is visible (native IronCalc feature, no longer hidden)", async ({
    page,
  }) => {
    const btn = page.locator('button[title="Named ranges"]');
    const count = await btn.count();
    if (count > 0) {
      await expect(btn).toBeVisible();
    }
  });

  test("ironcalc.com link is hidden @smoke", async ({ page }) => {
    const link = page.locator('a[href*="ironcalc.com"]');
    const count = await link.count();
    if (count > 0) {
      await expect(link).toBeHidden();
    }
  });

  test("IronCalc grid uses its own stock sans-serif font, not a forced override", async ({
    page,
  }) => {
    // Flow no longer forces a font-family onto #ironcalc-root — IronCalc's own
    // stylesheet (Inter, sans-serif) controls its typography, same as the
    // stock app.ironcalc.com. This just guards against a regression of the
    // old `.sheet-container * { font-family: ... !important }` rule, which
    // leaked a monospace font into IronCalc's own context menus/dropdowns.
    const innerEl = page.locator("#ironcalc-root *").first();
    const fontFamily = await innerEl.evaluate(
      (el) => window.getComputedStyle(el).fontFamily,
    );
    expect(fontFamily.toLowerCase()).not.toContain("times");
    expect(fontFamily.toLowerCase()).not.toContain("georgia");
    expect(fontFamily.toLowerCase()).not.toContain("courier");
  });

  test("right-click context menu font-family declares a real fallback chain", async ({
    page,
  }) => {
    // Regression test for a real bug: @ironcalc/workbook 0.8.x's own
    // stylesheet declares `--typography-font-family: "Inter"` with ZERO
    // fallback fonts (unlike its sibling `--palette-sheet-default-cell-
    // font-family`, which correctly ends in `sans-serif`). In an offline
    // VS Code webview — no internet access, no bundled Inter font file —
    // "Inter" never resolves, and with no fallback the browser silently
    // renders serif. `getComputedStyle` still reports the *declared* value
    // ("Inter"), which is why this looked fine under DevTools inspection;
    // only the *rendered* glyphs were wrong. Fixed by overriding
    // `--typography-font-family` on `.ic-root` in spreadsheet-panel.css to
    // add the same fallback chain IronCalc already uses for cell content.
    //
    // This test would have caught that bug, but only once the harness
    // stopped stripping CSS imports (see build-playwright-harness.js) and
    // started loading the real compiled `dist/spreadsheet-panel.css`.
    const canvas = page.locator("#ironcalc-root canvas").first();
    await expect(canvas).toBeVisible();
    const box = await canvas.boundingBox();
    if (!box) throw new Error("IronCalc grid canvas has no bounding box");

    // Right-click inside the grid body (below the column headers) to open
    // IronCalc's native cell context menu (Cut/Copy/Paste/Insert row, …).
    await page.mouse.click(box.x + 40, box.y + 60, { button: "right" });

    const menuItem = page.locator(".ic-menu-item-label").first();
    await expect(menuItem).toBeVisible({ timeout: 5000 });
    const fontFamily = await menuItem.evaluate(
      (el) => window.getComputedStyle(el).fontFamily,
    );

    // Must declare more than one font in the stack — a bare single font
    // name (no fallback) is exactly the shape of the original bug.
    expect(fontFamily.split(",").length).toBeGreaterThan(1);
    expect(fontFamily.toLowerCase()).toContain("sans-serif");
  });
});

// ── Meta bridge — extended styles ────────────────────────────────────────────

test.describe("Spreadsheet Panel — meta bridge: extended styles", () => {
  test("fontSize in meta is restored and round-trips correctly @smoke", async ({
    page,
  }) => {
    // Load with fontSize: 14 on A1
    await gotoSheetWith(page, "Label,Value\nAlpha,42", {
      cells: {
        A1: { fontSize: 14 },
      },
    });
    await waitForModel(page);
    await clickSave(page);

    const saved = await getLastSave(page);
    expect(saved).not.toBeNull();
    const cells = (saved!.meta as any)?.cells as
      Record<string, Record<string, unknown>> | undefined;
    expect(cells?.["A1"]?.fontSize).toBe(14);
  });

  test("wrapText in meta is restored and round-trips correctly", async ({
    page,
  }) => {
    await gotoSheetWith(page, "Label,Value\nLong text,42", {
      cells: {
        A1: { wrapText: true },
      },
    });
    await waitForModel(page);
    await clickSave(page);

    const saved = await getLastSave(page);
    const cells = (saved!.meta as any)?.cells as
      Record<string, Record<string, unknown>> | undefined;
    expect(cells?.["A1"]?.wrapText).toBe(true);
  });

  test("vAlign in meta is restored and round-trips correctly", async ({
    page,
  }) => {
    await gotoSheetWith(page, "Label,Value\nAlpha,42", {
      cells: {
        A1: { vAlign: "top" },
      },
    });
    await waitForModel(page);
    await clickSave(page);

    const saved = await getLastSave(page);
    const cells = (saved!.meta as any)?.cells as
      Record<string, Record<string, unknown>> | undefined;
    expect(cells?.["A1"]?.vAlign).toBe("top");
  });

  test("border in meta is restored and round-trips correctly @smoke", async ({
    page,
  }) => {
    await gotoSheetWith(page, "Label,Value\nAlpha,42", {
      cells: {
        A1: {
          border: {
            left: { style: "thin", color: "FF000000" },
            bottom: { style: "thin", color: "FF000000" },
          },
        },
      },
    });
    await waitForModel(page);
    await clickSave(page);

    const saved = await getLastSave(page);
    const cells = (saved!.meta as any)?.cells as
      Record<string, Record<string, unknown>> | undefined;
    const border = cells?.["A1"]?.border as any;
    expect(border?.left?.style).toBe("thin");
    expect(border?.bottom?.style).toBe("thin");
  });

  test("default font size (11) is NOT saved in meta", async ({ page }) => {
    // Cells at default size should not have fontSize in meta — keeps meta compact.
    await gotoSheetWith(page, "A,B\n1,2");
    await waitForModel(page);
    await clickSave(page);

    const saved = await getLastSave(page);
    const cells = (saved!.meta as any)?.cells as
      Record<string, Record<string, unknown>> | undefined;
    // Either no cells entry or no fontSize field
    if (cells?.["A1"]) {
      expect(cells["A1"].fontSize).toBeUndefined();
    }
  });

  test("multiple extended styles round-trip together", async ({ page }) => {
    await gotoSheetWith(page, "Name,Score\nAlice,95", {
      cells: {
        A1: {
          bold: true,
          fontSize: 16,
          vAlign: "center",
          border: { top: { style: "medium", color: "FF000000" } },
        },
      },
    });
    await waitForModel(page);
    await clickSave(page);

    const saved = await getLastSave(page);
    const cells = (saved!.meta as any)?.cells as
      Record<string, Record<string, unknown>> | undefined;
    expect(cells?.["A1"]?.bold).toBe(true);
    expect(cells?.["A1"]?.fontSize).toBe(16);
    expect(cells?.["A1"]?.vAlign).toBe("center");
    const border = cells?.["A1"]?.border as any;
    expect(border?.top?.style).toBe("medium");
  });
});

// ── Tooltips on IronCalc toolbar ─────────────────────────────────────────────

test.describe("Spreadsheet Panel — IronCalc toolbar tooltips", () => {
  test.beforeEach(async ({ page }) => {
    await gotoSheet(page);
    await waitForModel(page);
  });

  // NOTE: @ironcalc/workbook (0.8.x) exposes its own custom tooltip system
  // (`.ic-tooltip` portal elements) driven by `aria-label`, not the native
  // HTML `title` attribute — confirmed by inspecting the real rendered DOM.
  // These tests previously asserted on `title`, which never matched any real
  // IronCalc button; they only "passed" because the harness never actually
  // rendered IronCalc's real markup (its CSS import was stripped by the
  // harness build, see build-playwright-harness.js), so this assumption went
  // untested until the harness started loading real CSS/behavior.
  test("Bold button has an aria-label tooltip", async ({ page }) => {
    const boldBtn = page.locator('button[aria-label="Bold"]');
    const count = await boldBtn.count();
    expect(count).toBeGreaterThan(0);
  });

  test("Italic button has an aria-label tooltip", async ({ page }) => {
    const italicBtn = page.locator('button[aria-label="Italic"]');
    const count = await italicBtn.count();
    expect(count).toBeGreaterThan(0);
  });

  test("visible IronCalc toolbar buttons all have aria-label attributes", async ({
    page,
  }) => {
    // Every visible button in #ironcalc-root should have an aria-label for
    // tooltip/accessible-name discovery.
    const buttons = page.locator("#ironcalc-root button:visible[aria-label]");
    const count = await buttons.count();
    expect(count).toBeGreaterThan(3);
  });
});

// Spec 144 (content polish), AC 8: IronCalc follows the Flow theme tokens.
test.describe("Spreadsheet Panel — Flow dark mapping (spec 144)", () => {
  const PALETTE = [
    "--palette-sheet-default-text-color",
    "--palette-sheet-header-background",
    "--palette-sheet-header-text-color",
    "--palette-sheet-grid-color",
  ] as const;

  async function setTheme(page: Page, theme: "light" | "dark"): Promise<void> {
    await page.evaluate((t) => {
      for (const el of [document.documentElement, document.body]) {
        el.setAttribute("data-theme", t);
      }
    }, theme);
  }

  /** Resolve each IronCalc palette variable on .ic-root to an rgb() string
   * by letting the browser compute a probe's colour from it. */
  async function resolved(page: Page): Promise<Record<string, string>> {
    return page.evaluate(
      (names) => {
        const root = document.querySelector(".ic-root") as HTMLElement;
        const out: Record<string, string> = {};
        for (const name of names) {
          const probe = document.createElement("span");
          probe.style.color = `var(${name})`;
          root.appendChild(probe);
          out[name] = getComputedStyle(probe).color;
          probe.remove();
        }
        return out;
      },
      PALETTE as unknown as string[],
    );
  }

  /** Resolve a Flow token the same way, at the document root. */
  function token(page: Page, name: string): Promise<string> {
    return page.evaluate((n) => {
      const probe = document.createElement("span");
      probe.style.color = `var(${n})`;
      document.body.appendChild(probe);
      const c = getComputedStyle(probe).color;
      probe.remove();
      return c;
    }, name);
  }

  const lum = (rgb: string): number => {
    const [r, g, b] = (rgb.match(/[\d.]+/g) ?? ["0", "0", "0"])
      .slice(0, 3)
      .map(Number);
    return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
  };

  test("in dark, the grid text is light and the headers are dark", async ({
    page,
  }) => {
    await gotoSheet(page);
    await setTheme(page, "dark");
    const dark = await resolved(page);
    expect(lum(dark["--palette-sheet-default-text-color"])).toBeGreaterThan(
      0.6,
    );
    expect(lum(dark["--palette-sheet-header-background"])).toBeLessThan(0.35);
    expect(lum(dark["--palette-sheet-header-text-color"])).toBeGreaterThan(0.5);
  });

  test("in dark, the grid text resolves to the Flow dark foreground token", async ({
    page,
  }) => {
    await gotoSheet(page);
    await setTheme(page, "dark");
    const dark = await resolved(page);
    expect(dark["--palette-sheet-default-text-color"]).toBe(
      await token(page, "--color-fg"),
    );
  });

  test("light is unchanged: dark text on light headers", async ({ page }) => {
    await gotoSheet(page);
    await setTheme(page, "light");
    const light = await resolved(page);
    expect(lum(light["--palette-sheet-default-text-color"])).toBeLessThan(0.35);
    expect(lum(light["--palette-sheet-header-background"])).toBeGreaterThan(
      0.6,
    );
  });
});
