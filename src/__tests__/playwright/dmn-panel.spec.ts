/**
 * Flow DMN editor panel: shared ModelerPanel chrome, dmn-js DRD and decision
 * table views, zoom/undo, edit -> Apply to note and file-mode dirty reporting.
 */
import { test, expect, type Page } from "@playwright/test";
import * as fs from "fs";
import * as path from "path";

const PAGE_URL = "/dmn-panel.html";
const LOAD_TIMEOUT = 20_000;
const SCREENSHOT_DIR = path.resolve(
  "specs/201-dmn-form-panels/acceptance/dmn-form-panels",
);

async function gotoPanel(page: Page, url: string = PAGE_URL): Promise<void> {
  await page.setViewportSize({ width: 1280, height: 820 });
  await page.goto(url);
  await page.waitForSelector(".dmn-panel-root", { timeout: LOAD_TIMEOUT });
  await page.waitForSelector("#dmn-canvas .djs-element", {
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

async function dragDecision(page: Page, dx: number, dy: number): Promise<void> {
  const node = page.locator('.djs-element[data-element-id="Decision_1"]');
  await expect(node).toBeVisible({ timeout: LOAD_TIMEOUT });
  const box = await node.boundingBox();
  if (!box) throw new Error("Decision_1 has no bounding box");
  const startX = box.x + box.width / 2;
  const startY = box.y + box.height / 2;
  await page.mouse.move(startX, startY);
  await page.mouse.down();
  await page.mouse.move(startX + dx, startY + dy, { steps: 8 });
  await page.mouse.up();
}

async function capture(
  page: Page,
  name: string,
  dir: string = SCREENSHOT_DIR,
): Promise<void> {
  fs.mkdirSync(dir, { recursive: true });
  await page.screenshot({
    path: path.join(dir, name),
    animations: "disabled",
  });
}

test.describe("DMN panel", () => {
  test("loads the DRD, toolbar and shared zoom controls without console errors @smoke", async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on("console", (msg) => {
      if (msg.type() === "error") errors.push(msg.text());
    });
    page.on("pageerror", (err) => errors.push(err.message));

    await gotoPanel(page);
    await expect(page.locator("#dmn-canvas .djs-element")).not.toHaveCount(0);
    await expect(page.locator(".dmn-toolbar")).toBeVisible();
    await expect(page.locator(".dmn-panel-root")).toContainText("DMN decision");
    await expect(
      page.locator('[role="tablist"][aria-label="DMN view"] [role="tab"]'),
    ).toHaveText(["Diagram", "Decision table", "Literal expression"]);
    await expect(
      page.locator('[data-slot="zoom"] [aria-label="Zoom out"]'),
    ).toBeVisible();
    await expect(
      page.locator('[data-slot="zoom"] [aria-label="Zoom in"]'),
    ).toBeVisible();
    await expect(
      page.locator('[data-slot="fit"] [aria-label="Fit diagram"]'),
    ).toBeVisible();
    await expect(page.locator(".dmn-panel-root .flow-statusbar")).toBeVisible();
    // dmn-js renders its palette with the DMN icons.
    await expect(page.locator(".djs-palette")).toBeVisible();
    expect(errors).toEqual([]);
  });

  test("switches to the decision table view and edits a rule cell", async ({
    page,
  }) => {
    await gotoPanel(page);
    await page
      .locator('[role="tablist"][aria-label="DMN view"] [role="tab"]')
      .filter({ hasText: "Decision table" })
      .click();
    const table = page.locator(".dmn-decision-table-container");
    await expect(table).toBeVisible({ timeout: LOAD_TIMEOUT });
    await expect(page.locator(".dmn-panel-root")).toContainText("Discount");
    const cell = table.locator(
      '.cell.input-cell[data-element-id="UnaryTests_1"]',
    );
    await expect(cell).toContainText("< 100");
    await cell.locator('[role="textbox"]').first().click();
    await page.keyboard.press("ControlOrMeta+A");
    await page.keyboard.type("< 50");
    await page.keyboard.press("Tab");
    await page.getByRole("button", { name: "Apply to note" }).click();
    const save = (await posted(page))
      .filter((m) => m.type === "modelerPanelSave")
      .pop();
    expect(String(save?.content)).toContain("&lt; 50");
    expect(String(save?.svg)).toContain("<svg");
  });

  test("edits a DRD element, applies the model to the note and undoes it", async ({
    page,
  }) => {
    await gotoPanel(page);
    const undo = page.locator('[aria-label^="Undo"]');
    const redo = page.locator('[aria-label^="Redo"]');
    await expect(undo).toBeDisabled();
    await dragDecision(page, 70, 30);
    await expect(undo).toBeEnabled();
    await undo.click();
    await expect(redo).toBeEnabled();
    await redo.click();
    await expect(undo).toBeEnabled();

    await page.getByRole("button", { name: "Apply to note" }).click();
    const save = (await posted(page))
      .filter((m) => m.type === "modelerPanelSave")
      .pop();
    expect(save?.format).toBe("dmn");
    expect(String(save?.content)).toContain("<definitions");
    expect(String(save?.svg)).toContain("<svg");
    expect(String(save?.content)).not.toBe(
      await page.evaluate(
        () =>
          (window as unknown as { FLOW_DMN_SAMPLE_XML: string })
            .FLOW_DMN_SAMPLE_XML,
      ),
    );
  });

  test("an import failure shows InlineError with Retry", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 820 });
    await page.goto(`${PAGE_URL}#broken`);
    await page.waitForSelector(".dmn-panel-root", { timeout: LOAD_TIMEOUT });
    const alert = page.locator(".ui-inline-error");
    await expect(alert).toBeVisible({ timeout: LOAD_TIMEOUT });
    await expect(alert).toHaveAttribute("role", "alert");
    await expect(alert).toContainText("This diagram could not be opened");
    await expect(
      alert.getByRole("button", { name: "Retry", exact: true }),
    ).toBeVisible();
  });

  test("file mode shows Save and Saved/Unsaved, saves latest XML and reports failures", async ({
    page,
  }) => {
    await gotoPanel(page, `${PAGE_URL}#file`);
    const tag = page.locator(".ui-panel-shell-tag");
    const save = page.locator('[data-slot="actions"] .ui-button-primary');
    await expect(tag).toHaveText("Saved");
    await expect(save).toBeDisabled();
    await expect(save).toHaveAccessibleName("Save");

    await dragDecision(page, 40, 20);
    await expect(tag).toHaveText("Unsaved");
    await expect(save).toBeEnabled();
    await expect
      .poll(async () =>
        (await posted(page)).some(
          (m) => m.type === "modelerDocumentChanged" && m.format === "dmn",
        ),
      )
      .toBe(true);

    await save.click();
    await expect
      .poll(async () =>
        (await posted(page)).some((m) => m.type === "modelerDocumentSave"),
      )
      .toBe(true);
    const request = (await posted(page))
      .filter((m) => m.type === "modelerDocumentSave")
      .pop();
    expect(request?.format).toBe("dmn");
    expect(String(request?.content)).toContain("<definitions");
    await expect(save).toBeDisabled();

    await page.evaluate(
      ({ requestId }) =>
        window.dispatchEvent(
          new MessageEvent("message", {
            data: {
              type: "modelerDocumentSaveResult",
              format: "dmn",
              requestId,
              ok: true,
            },
          }),
        ),
      { requestId: String(request?.requestId) },
    );
    await expect(tag).toHaveText("Saved");
    await expect(save).toBeDisabled();

    await dragDecision(page, 10, 5);
    await expect(tag).toHaveText("Unsaved");
    await save.click();
    await expect
      .poll(
        async () =>
          (await posted(page)).filter((m) => m.type === "modelerDocumentSave")
            .length,
      )
      .toBe(2);
    const failed = (await posted(page))
      .filter((m) => m.type === "modelerDocumentSave")
      .pop();
    await page.evaluate(
      ({ requestId }) =>
        window.dispatchEvent(
          new MessageEvent("message", {
            data: {
              type: "modelerDocumentSaveResult",
              format: "dmn",
              requestId,
              ok: false,
              error: "read-only file",
            },
          }),
        ),
      { requestId: String(failed?.requestId) },
    );
    await expect(tag).toHaveText("Unsaved");
    const alert = page.locator(".ui-inline-error");
    await expect(alert).toContainText("The diagram could not be saved");
    await expect(alert).toContainText("read-only file");
    await expect(
      alert.getByRole("button", { name: "Retry", exact: true }),
    ).toBeVisible();

    await page.keyboard.press("ControlOrMeta+s");
    await expect
      .poll(
        async () =>
          (await posted(page)).filter((m) => m.type === "modelerDocumentSave")
            .length,
      )
      .toBe(3);
  });

  test("captures a fresh DMN file save toolbar screenshot when requested", async ({
    page,
  }) => {
    test.skip(
      process.env.FLOW_ACCEPTANCE_CAPTURE !== "1",
      "set FLOW_ACCEPTANCE_CAPTURE=1 to refresh harness screenshots",
    );
    await gotoPanel(page, `${PAGE_URL}#file`);
    await dragDecision(page, 20, 10);
    await expect(page.locator(".ui-panel-shell-tag")).toHaveText("Unsaved");
    await capture(
      page,
      "dmn-file-save-toolbar.png",
      path.resolve(
        "specs/281-diagram-save-treatment/acceptance/diagram-save-treatment",
      ),
    );
  });

  test("captures a fresh DMN panel frame screenshot when requested", async ({
    page,
  }) => {
    test.skip(
      process.env.FLOW_ACCEPTANCE_CAPTURE !== "1",
      "set FLOW_ACCEPTANCE_CAPTURE=1 to refresh harness screenshots",
    );
    await gotoPanel(page, `${PAGE_URL}#file`);
    await expect(page.locator("#dmn-canvas .djs-element")).not.toHaveCount(0);
    await capture(page, "dmn-panel-file.png");
  });
});
