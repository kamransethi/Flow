/**
 * Flow Form designer panel (spec 198 Phase C): shared ModelerPanel chrome,
 * form-js palette/canvas/properties, edit -> Apply to note and file-mode dirty
 * reporting.
 */
import { test, expect, type Page } from "@playwright/test";
import * as fs from "fs";
import * as path from "path";

const PAGE_URL = "/form-panel.html";
const LOAD_TIMEOUT = 25_000;
const SCREENSHOT_DIR = path.resolve(
  "specs/201-dmn-form-panels/acceptance/dmn-form-panels",
);

async function gotoPanel(page: Page, url: string = PAGE_URL): Promise<void> {
  await page.setViewportSize({ width: 1280, height: 820 });
  await page.goto(url);
  await page.waitForSelector(".form-panel-root", { timeout: LOAD_TIMEOUT });
  await page.waitForSelector("#form-canvas .fjs-editor-container", {
    timeout: LOAD_TIMEOUT,
  });
}

async function posted(page: Page): Promise<Array<Record<string, unknown>>> {
  return page.evaluate(
    () =>
      (window as unknown as { __posted: Array<Record<string, unknown>> })
        .__posted,
  );
}

/** Keyboard-add one field from the palette (the palette's Enter action). */
async function addTextField(page: Page): Promise<void> {
  const field = page
    .locator('.fjs-palette-field[data-field-type="textfield"]')
    .first();
  await expect(field).toBeVisible({ timeout: LOAD_TIMEOUT });
  await field.focus();
  await page.keyboard.press("Enter");
}

async function capture(page: Page, name: string): Promise<void> {
  fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
  await page.screenshot({
    path: path.join(SCREENSHOT_DIR, name),
    animations: "disabled",
  });
}

test.describe("Form panel", () => {
  test("loads the designer, palette, properties and shared chrome without console errors @smoke", async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on("console", (msg) => {
      if (msg.type() === "error") errors.push(msg.text());
    });
    page.on("pageerror", (err) => errors.push(err.message));

    await gotoPanel(page);
    await expect(page.locator(".form-panel-root")).toContainText("Form");
    await expect(
      page.locator('[role="toolbar"][aria-label="Form designer"]'),
    ).toBeVisible();
    await expect(
      page.locator('[role="toolbar"][aria-label="Form designer"]'),
    ).toContainText("Drag fields from the palette onto the form.");
    await expect(
      page.locator('[data-slot="zoom"] [aria-label="Zoom out"]'),
    ).toBeVisible();
    await expect(
      page.locator('[data-slot="zoom"] [aria-label="Zoom in"]'),
    ).toBeVisible();
    await expect(
      page.locator('[data-slot="fit"] [aria-label="Fit diagram"]'),
    ).toBeVisible();
    await expect(
      page.locator(".form-panel-root .flow-statusbar"),
    ).toBeVisible();

    const palette = page.locator(".fjs-palette");
    await expect(palette).toBeVisible({ timeout: LOAD_TIMEOUT });
    await expect(palette).toContainText("Components");
    for (const label of [
      "Text field",
      "Number",
      "Checkbox",
      "Select",
      "Text area",
      "Button",
    ]) {
      await expect(
        palette.locator(".fjs-palette-field", { hasText: label }).first(),
      ).toBeVisible();
    }
    await expect(page.locator(".fjs-properties-container")).toBeVisible();
    await expect(page.locator(".fjs-form-container")).toContainText(
      "Full name",
    );
    await expect(page.locator(".fjs-form-container")).toContainText(
      "Submit request",
    );
    expect(errors).toEqual([]);
  });

  test("adds a field from the palette and applies the schema to the note", async ({
    page,
  }) => {
    await gotoPanel(page);
    const before = await page.evaluate(
      () =>
        (
          JSON.parse(
            (window as unknown as { FLOW_FORM_SAMPLE_SCHEMA: string })
              .FLOW_FORM_SAMPLE_SCHEMA,
          ) as { components: unknown[] }
        ).components.length,
    );
    const fieldCount = () =>
      page.locator(".fjs-form-container .fjs-form-field").count();
    const initialFields = await fieldCount();
    await addTextField(page);
    await expect.poll(fieldCount).toBe(initialFields + 1);

    await page.getByRole("button", { name: "Apply to note" }).click();
    const save = (await posted(page))
      .filter((m) => m.type === "modelerPanelSave")
      .pop();
    expect(save?.format).toBe("form");
    expect(save?.svg).toBe("");
    const schema = JSON.parse(String(save?.content)) as {
      components: Array<{ label?: string }>;
    };
    expect(schema.components).toHaveLength(before + 1);
    expect(
      schema.components.some((field) => field.label === "Text field"),
    ).toBe(true);
  });

  test("selecting a field shows its properties and undo/redo work", async ({
    page,
  }) => {
    await gotoPanel(page);
    const undo = page.locator('[aria-label^="Undo"]');
    const redo = page.locator('[aria-label^="Redo"]');
    await expect(undo).toBeDisabled();
    await addTextField(page);
    await expect(undo).toBeEnabled();
    await undo.click();
    await expect(redo).toBeEnabled();
    await redo.click();
    await expect(undo).toBeEnabled();

    await page
      .locator('.fjs-form-container .fjs-element[data-field-type="textfield"]')
      .first()
      .click();
    await expect(page.locator(".fjs-properties-container")).toContainText(
      "General",
    );
    await expect(page.locator(".fjs-properties-container")).toContainText(
      "Field label",
    );
  });

  test("an import failure shows InlineError with Retry", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 820 });
    await page.goto(`${PAGE_URL}#broken`);
    await page.waitForSelector(".form-panel-root", { timeout: LOAD_TIMEOUT });
    const alert = page.locator(".ui-inline-error");
    await expect(alert).toBeVisible({ timeout: LOAD_TIMEOUT });
    await expect(alert).toHaveAttribute("role", "alert");
    await expect(alert).toContainText("This diagram could not be opened");
    await expect(
      alert.getByRole("button", { name: "Retry", exact: true }),
    ).toBeVisible();
  });

  test("file mode reports schema edits as the dirty-state signal", async ({
    page,
  }) => {
    await gotoPanel(page, `${PAGE_URL}#file`);
    await expect(
      page.locator('[data-slot="actions"] .ui-button-primary'),
    ).toHaveCount(0);
    await addTextField(page);
    await expect
      .poll(async () =>
        (await posted(page)).some(
          (m) => m.type === "modelerDocumentChanged" && m.format === "form",
        ),
      )
      .toBe(true);
    const changed = (await posted(page))
      .filter((m) => m.type === "modelerDocumentChanged")
      .pop();
    const schema = JSON.parse(String(changed?.content)) as {
      components: unknown[];
    };
    expect(schema.components.length).toBeGreaterThan(0);
  });

  test("captures a fresh Form panel frame screenshot when requested", async ({
    page,
  }) => {
    test.skip(
      process.env.FLOW_ACCEPTANCE_CAPTURE !== "1",
      "set FLOW_ACCEPTANCE_CAPTURE=1 to refresh harness screenshots",
    );
    await gotoPanel(page, `${PAGE_URL}#block`);
    await page
      .locator('.fjs-form-container .fjs-element[data-field-type="textfield"]')
      .first()
      .click();
    await expect(page.locator(".fjs-properties-container")).toContainText(
      "General",
    );
    await capture(page, "form-panel-designer.png");
  });
});
