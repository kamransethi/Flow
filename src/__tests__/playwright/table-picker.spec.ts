/**
 * Grid-hover table picker in a real browser (spec 127 L7, UX review 6.9).
 *
 * Uses toolbar.html: the production toolbar over TipTap with the bundled
 * webview CSS. Jest covers the size model, keyboard and Custom size…; this
 * checks real hover, placement under the Table ▾ trigger and the inserted
 * table.
 */

import { test, expect, type Page } from "@playwright/test";
import type { ToolbarHarnessApi } from "./harness/toolbar-harness";

const PAGE = "/toolbar.html";

type HarnessWindow = { toolbarAPI: ToolbarHarnessApi };

async function open(page: Page): Promise<void> {
  await page.goto(PAGE);
  await page.waitForFunction(
    () => (window as unknown as HarnessWindow).toolbarAPI?.isReady(),
    undefined,
    { timeout: 10_000 },
  );
  await page.evaluate(() => {
    const api = (window as unknown as HarnessWindow).toolbarAPI;
    api.setHtml("<p>Hello world</p>");
    api.setCursor(3);
  });
}

const tableShape = (page: Page) =>
  page.evaluate(() =>
    (window as unknown as HarnessWindow).toolbarAPI.tableShape(),
  );

async function openPicker(page: Page): Promise<void> {
  await page.locator('[data-toolbar-item="table"]').click();
  await page.getByRole("menuitem", { name: "Insert table" }).click();
  await expect(page.locator(".ui-table-picker")).toBeVisible();
}

const cell = (page: Page, row: number, col: number) =>
  page.locator(`.ui-table-picker-cell[data-row="${row}"][data-col="${col}"]`);

test.describe("table picker", () => {
  test("opens under the Table trigger with the 3 × 3 default lit", async ({
    page,
  }) => {
    await open(page);
    await openPicker(page);

    await expect(page.locator(".ui-table-picker-cell")).toHaveCount(64);
    await expect(page.locator(".ui-table-picker-cell.is-on")).toHaveCount(9);
    await expect(page.locator(".ui-table-picker-readout")).toHaveText("3 × 3");
    await expect(cell(page, 3, 3)).toBeFocused();

    const trigger = await page
      .locator('[data-toolbar-item="table"]')
      .boundingBox();
    const picker = await page.locator(".ui-table-picker").boundingBox();
    expect(picker!.y).toBeGreaterThanOrEqual(trigger!.y + trigger!.height);
    expect(Math.abs(picker!.x - trigger!.x)).toBeLessThan(24);
  });

  test("hover highlights columns × rows and a click inserts that table", async ({
    page,
  }) => {
    await open(page);
    await openPicker(page);

    await cell(page, 3, 5).hover();
    await expect(page.locator(".ui-table-picker-readout")).toHaveText("5 × 3");
    await expect(page.locator(".ui-table-picker-cell.is-on")).toHaveCount(15);

    await cell(page, 3, 5).click();
    await expect(page.locator(".ui-table-picker")).toHaveCount(0);
    expect(await tableShape(page)).toEqual({
      rows: 3,
      cols: 5,
      headerCells: 5,
    });
    await expect(page.locator("#editor table th")).toHaveCount(5);
  });

  test("arrow keys and Enter insert; Escape closes without a table", async ({
    page,
  }) => {
    await open(page);
    await openPicker(page);
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("ArrowDown");
    await expect(page.locator(".ui-table-picker-readout")).toHaveText("4 × 4");
    await page.keyboard.press("Enter");
    expect(await tableShape(page)).toEqual({
      rows: 4,
      cols: 4,
      headerCells: 4,
    });

    await open(page);
    await openPicker(page);
    await page.keyboard.press("Escape");
    await expect(page.locator(".ui-table-picker")).toHaveCount(0);
    expect(await tableShape(page)).toBeNull();
  });

  test("Custom size… opens the dialog", async ({ page }) => {
    await open(page);
    await openPicker(page);
    await page.locator(".ui-table-picker-custom").click();
    await expect(page.locator(".ui-table-picker")).toHaveCount(0);
    await expect(
      page.getByRole("dialog", { name: "Insert table" }),
    ).toBeVisible();
  });
});
