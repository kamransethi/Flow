/**
 * Flow BPMN editor panel: toolbar, alignment/spacing/resize, color, links and
 * canvas controls on the real bpmn-js modeler.
 */
import { test, expect, type Page } from "@playwright/test";
import * as fs from "fs";
import * as path from "path";

const PAGE_URL = "/bpmn-panel.html";
const LOAD_TIMEOUT = 20_000;
const SCREENSHOT_DIR = path.resolve(
  "specs/188-bpmn-editor-features/acceptance/bpmn-editor-features",
);
const MENU_SCREENSHOT_DIR = path.resolve(
  "specs/191-bpmn-context-menu/acceptance/bpmn-context-menu",
);

async function gotoPanel(page: Page, url: string = PAGE_URL): Promise<void> {
  await page.setViewportSize({ width: 1280, height: 820 });
  await page.goto(url);
  await page.waitForSelector(".bpmn-panel-root", { timeout: LOAD_TIMEOUT });
  await page.waitForSelector("#bpmn-canvas .djs-element", {
    timeout: LOAD_TIMEOUT,
  });
}

async function rightClickElement(
  page: Page,
  id: string,
  fx = 0.5,
  fy = 0.5,
): Promise<void> {
  const delivered = await page.evaluate(
    ({ id: elementId, fx: fxRatio, fy: fyRatio }) => {
      const element = document.querySelector(
        `#bpmn-canvas .djs-element[data-element-id="${elementId}"]`,
      );
      if (!element) return false;
      const rect = element.getBoundingClientRect();
      element.dispatchEvent(
        new MouseEvent("contextmenu", {
          bubbles: true,
          cancelable: true,
          button: 2,
          clientX: rect.left + rect.width * fxRatio,
          clientY: rect.top + rect.height * fyRatio,
        }),
      );
      return true;
    },
    { id, fx, fy },
  );
  if (!delivered) throw new Error(`element ${id} has no rendered element`);
}

function menuItem(page: Page, label: string) {
  const escaped = label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return page.locator(".ui-menu-floating .ui-menu-item").filter({
    has: page.locator(".ui-menu-text", {
      hasText: new RegExp(`^${escaped}$`),
    }),
  });
}

function openMenu(page: Page, label: string) {
  return page.locator(`.ui-menu-floating[role="menu"][aria-label="${label}"]`);
}

async function closeMenu(page: Page): Promise<void> {
  await page.keyboard.press("Escape");
}

async function rightClickCanvas(page: Page): Promise<void> {
  await page.mouse.click(1180, 730, { button: "right" });
}

const IS_MAC = process.platform === "darwin";
const fmt = (key: string): string => (IS_MAC ? `⌘${key}` : `Ctrl+${key}`);
const UNDO_LABEL = `Undo (${fmt("Z")})`;
const REDO_LABEL = `Redo (${fmt("Y")})`;
const GRID_LABEL = `Grid snapping — hold ${fmt("Drag")} to bypass`;
const SEARCH_LABEL = `Search diagram (${fmt("F")})`;

function toolbarButton(page: Page, name: string) {
  return page
    .locator(".bpmn-panel-root")
    .getByRole("button", { name, exact: true });
}

async function elementBox(
  page: Page,
  id: string,
): Promise<{ x: number; y: number; width: number; height: number }> {
  return page.evaluate((elementId) => {
    const group = document.querySelector(
      `#bpmn-canvas .djs-element[data-element-id="${elementId}"]`,
    ) as SVGGElement | null;
    const visual = group?.querySelector(".djs-visual");
    const shape = visual?.firstElementChild;
    const box = (shape as SVGGraphicsElement | null)?.getBBox();
    const matrix = group?.transform?.baseVal?.consolidate()?.matrix;
    return {
      x: matrix?.e ?? Number.NaN,
      y: matrix?.f ?? Number.NaN,
      width: box?.width ?? Number.NaN,
      height: box?.height ?? Number.NaN,
    };
  }, id);
}

async function clickElement(
  page: Page,
  id: string,
  shift = false,
): Promise<void> {
  const locator = page.locator(
    `#bpmn-canvas .djs-element[data-element-id="${id}"]`,
  );
  if (shift) await page.keyboard.down("Shift");
  await locator.click();
  if (shift) await page.keyboard.up("Shift");
}

async function selectElements(page: Page, ids: string[]): Promise<void> {
  await clickElement(page, ids[0]);
  for (const id of ids.slice(1)) await clickElement(page, id, true);
}

async function colorOf(page: Page, id: string): Promise<string> {
  return page.evaluate((elementId) => {
    const shape = document.querySelector(
      `#bpmn-canvas .djs-element[data-element-id="${elementId}"] .djs-visual > *`,
    );
    return shape ? getComputedStyle(shape).fill : "";
  }, id);
}

async function posted(page: Page): Promise<Array<Record<string, unknown>>> {
  return page.evaluate(
    () =>
      (window as unknown as { __posted: Array<Record<string, unknown>> })
        .__posted,
  );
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

test.describe("BPMN panel", () => {
  test("loads the toolbar and sample diagram without console errors @smoke", async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on("console", (msg) => {
      if (msg.type() === "error") errors.push(msg.text());
    });
    page.on("pageerror", (err) => errors.push(err.message));

    await gotoPanel(page);

    await expect(page.locator(".bpmn-toolbar")).toBeVisible();
    await expect(toolbarButton(page, "Color")).toBeVisible();
    await expect(toolbarButton(page, "Align left")).toBeVisible();
    await expect(
      page.locator('.djs-element[data-element-id="Task_1"]'),
    ).toBeVisible();
    await expect(page.locator(".bpmn-link-badge")).toHaveCount(1);
    expect(errors).toEqual([]);
  });

  test("selection enables align, size and link controls and alignment moves shapes", async ({
    page,
  }) => {
    await gotoPanel(page);
    await clickElement(page, "Task_1");

    await expect(toolbarButton(page, "Color")).toBeEnabled();
    await expect(toolbarButton(page, "Size")).toBeEnabled();
    await expect(toolbarButton(page, "Link")).toBeEnabled();
    await expect(toolbarButton(page, "Align left")).toBeDisabled();

    await clickElement(page, "Task_2", true);
    await clickElement(page, "Task_3", true);
    await expect(toolbarButton(page, "Align left")).toBeEnabled();
    await expect(toolbarButton(page, "Align top")).toBeEnabled();
    await expect(toolbarButton(page, "Distribute horizontally")).toBeEnabled();
    await expect(
      toolbarButton(page, "Space evenly horizontally"),
    ).toBeEnabled();

    await toolbarButton(page, "Align top").click();
    expect((await elementBox(page, "Task_2")).y).toBe(110);
    expect((await elementBox(page, "Task_3")).y).toBe(110);

    await toolbarButton(page, UNDO_LABEL).click();
    expect((await elementBox(page, "Task_2")).y).toBe(150);
    expect((await elementBox(page, "Task_3")).y).toBe(180);

    await toolbarButton(page, "Distribute horizontally").click();
    expect((await elementBox(page, "Task_2")).x).not.toBe(310);
  });

  test("spaces shapes evenly and moves the diagram to the origin", async ({
    page,
  }) => {
    await gotoPanel(page);
    await selectElements(page, ["Task_1", "Task_2", "Task_3"]);

    await toolbarButton(page, "Space evenly horizontally").click();
    expect(await elementBox(page, "Task_1")).toMatchObject({ x: 130 });
    expect(await elementBox(page, "Task_2")).toMatchObject({ x: 320 });
    expect(await elementBox(page, "Task_3")).toMatchObject({ x: 500 });

    await toolbarButton(page, UNDO_LABEL).click();
    await toolbarButton(page, GRID_LABEL).click();
    await toolbarButton(page, "Space evenly horizontally").click();
    expect((await elementBox(page, "Task_2")).x).toBe(315);

    await toolbarButton(page, "Move to origin").click();
    expect(await elementBox(page, "Task_1")).toMatchObject({ x: 90, y: 0 });
    expect(await elementBox(page, "StartEvent_1")).toMatchObject({ x: 0 });
  });

  test("resizes tasks and events through the size popover with constraints", async ({
    page,
  }) => {
    await gotoPanel(page);
    await clickElement(page, "Task_1");
    await expect(page.locator(".djs-resizer")).not.toHaveCount(0);
    await toolbarButton(page, "Size").click();
    await page.getByLabel("Width (px)").fill("160");
    await page.getByLabel("Height (px)").fill("100");
    await page.getByRole("button", { name: "Apply", exact: true }).click();
    await expect
      .poll(async () => (await elementBox(page, "Task_1")).width)
      .toBe(160);
    expect((await elementBox(page, "Task_1")).height).toBe(100);

    await toolbarButton(page, "Size").click();
    await page.getByLabel("Width (px)").fill("50");
    await page.getByRole("button", { name: "Apply", exact: true }).click();
    await expect(page.locator(".bpmn-popover-error")).toContainText(
      "Minimum size is 100 x 80 px",
    );
    expect((await elementBox(page, "Task_1")).width).toBe(160);
    await page.keyboard.press("Escape");

    await clickElement(page, "EndEvent_1");
    await expect(page.locator(".djs-resizer")).not.toHaveCount(0);
    await toolbarButton(page, "Size").click();
    await page.getByLabel("Width (px)").fill("72");
    await expect(page.getByLabel("Height (px)")).toHaveValue("72");
    await page.getByRole("button", { name: "Apply", exact: true }).click();
    await expect
      .poll(async () => (await elementBox(page, "EndEvent_1")).width)
      .toBe(72);
    expect((await elementBox(page, "EndEvent_1")).height).toBe(72);
  });

  test("colors elements, resets them and keeps explicit colors in dark mode", async ({
    page,
  }) => {
    await gotoPanel(page);
    await clickElement(page, "Task_1");
    expect(await colorOf(page, "Task_1")).toBe("rgb(255, 255, 255)");

    await toolbarButton(page, "Color").click();
    await page.getByRole("button", { name: "Blue", exact: true }).click();
    expect(await colorOf(page, "Task_1")).toBe("rgb(219, 234, 254)");
    const coloredClass = await page.evaluate(
      () =>
        document
          .querySelector('.djs-element[data-element-id="Task_1"]')
          ?.classList.contains("flow-bpmn-colored") ?? false,
    );
    expect(coloredClass).toBe(true);

    await page.evaluate(() => {
      document.documentElement.setAttribute("data-theme", "dark");
      document.body.setAttribute("data-theme", "dark");
    });
    expect(await colorOf(page, "Task_1")).toBe("rgb(219, 234, 254)");
    expect(await colorOf(page, "Task_2")).not.toBe("white");

    await page.getByRole("button", { name: "Default", exact: true }).click();
    expect(await colorOf(page, "Task_1")).not.toBe("rgb(219, 234, 254)");
  });

  test("edits, opens and removes element links and preserves link XML", async ({
    page,
  }) => {
    await gotoPanel(page);
    await expect(page.locator(".bpmn-link-badge")).toHaveCount(1);

    await page.locator(".bpmn-link-badge").click();
    expect(await posted(page)).toContainEqual({
      type: "openExternalLink",
      url: "https://example.com/review",
    });

    await clickElement(page, "Task_2");
    await toolbarButton(page, "Link").click();
    const targetInput = page.getByLabel("Link target");
    await targetInput.fill("javascript:alert(1)");
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await expect(page.locator(".bpmn-popover-error")).toContainText(
      "Use http://, https://, mailto:, or a workspace path",
    );
    await expect(page.locator(".bpmn-link-badge")).toHaveCount(1);

    await targetInput.fill("notes/approve.md#step");
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await expect(page.locator(".bpmn-link-badge")).toHaveCount(2);

    await toolbarButton(page, "Link").click();
    await page.getByRole("button", { name: "Open", exact: true }).click();
    expect(await posted(page)).toContainEqual({
      type: "openFileLink",
      path: "notes/approve.md#step",
    });
    await page.getByRole("button", { name: "Remove", exact: true }).click();
    await expect(page.locator(".bpmn-link-badge")).toHaveCount(1);

    await toolbarButton(page, "Link").click();
    await page.getByLabel("Link target").fill("https://example.com/approve");
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await page.getByRole("button", { name: "Apply to note" }).click();
    const save = (await posted(page))
      .filter((m) => m.type === "modelerPanelSave")
      .pop();
    expect(String(save?.content)).toContain(
      'flow:link href="https://example.com/approve"',
    );
    expect(String(save?.content)).toContain(
      'flow:link href="https://example.com/review"',
    );
    expect(String(save?.svg)).not.toContain("bpmn-link-badge");
  });

  test("canvas controls undo, zoom, fit, grid and search work", async ({
    page,
  }) => {
    await gotoPanel(page);
    await expect(toolbarButton(page, UNDO_LABEL)).toBeDisabled();
    await expect(toolbarButton(page, REDO_LABEL)).toBeDisabled();

    const zoomSlot = page.locator('[data-slot="zoom"]');
    await expect(
      zoomSlot.getByRole("button", { name: "Zoom out", exact: true }),
    ).toBeVisible();
    await expect(
      zoomSlot.getByRole("button", { name: "Zoom in", exact: true }),
    ).toBeVisible();
    await expect(
      page
        .locator('[data-slot="fit"]')
        .getByRole("button", { name: "Fit diagram", exact: true }),
    ).toBeVisible();
    await expect(
      page
        .locator('[data-slot="primary"]')
        .getByRole("button", { name: SEARCH_LABEL, exact: true }),
    ).toBeVisible();
    const zoomReadout = page.locator(".bpmn-toolbar-zoom");
    const initialZoom = await zoomReadout.textContent();
    expect(initialZoom).toMatch(/^\d+%$/);
    await toolbarButton(page, "Zoom in").click();
    await expect(zoomReadout).not.toHaveText(initialZoom ?? "");
    await zoomReadout.click();
    await expect(zoomReadout).toHaveText("100%");

    const grid = toolbarButton(page, GRID_LABEL);
    await expect(grid).toHaveAttribute("aria-pressed", "true");
    await grid.click();
    await expect(grid).toHaveAttribute("aria-pressed", "false");

    await toolbarButton(page, SEARCH_LABEL).click();
    await expect(page.locator(".djs-search-container.open")).toBeVisible();
    await page.keyboard.press("Escape");

    await expect(
      page.locator(".djs-palette .entry.bpmn-icon-space-tool"),
    ).toBeVisible();

    await clickElement(page, "Task_1");
    await toolbarButton(page, "Color").click();
    await page.getByRole("button", { name: "Green", exact: true }).click();
    await expect(toolbarButton(page, UNDO_LABEL)).toBeEnabled();
    await toolbarButton(page, UNDO_LABEL).click();
    await expect(toolbarButton(page, REDO_LABEL)).toBeEnabled();
    expect(await colorOf(page, "Task_1")).toBe("rgb(255, 255, 255)");
  });

  test("context menu edits a task with clipboard, rename, replace, append, color, link, size and delete", async ({
    page,
  }) => {
    await gotoPanel(page);
    await rightClickElement(page, "Task_1");
    await expect(openMenu(page, "Task actions")).toBeVisible();
    await expect(menuItem(page, "Paste")).toHaveAttribute(
      "aria-disabled",
      "true",
    );
    await expect(menuItem(page, "Cut")).toBeVisible();
    await expect(menuItem(page, "Rename")).toBeVisible();
    await expect(menuItem(page, "Change type…")).toBeVisible();
    await expect(menuItem(page, "Size…")).toBeVisible();
    await expect(menuItem(page, "Delete")).toHaveClass(/ui-menu-item-danger/);

    await closeMenu(page);
    await rightClickElement(page, "Task_2");
    await menuItem(page, "Copy").click();
    await expect(page.locator(".ui-menu-floating")).toHaveCount(0);

    const beforePaste = await page
      .locator(".djs-element.djs-shape[data-element-id]")
      .count();
    await rightClickCanvas(page);
    await expect(openMenu(page, "Canvas actions")).toBeVisible();
    await expect(menuItem(page, "Paste")).not.toHaveAttribute(
      "aria-disabled",
      "true",
    );
    await menuItem(page, "Paste").click();
    await page.mouse.move(1010, 520);
    await page.mouse.click(1010, 520);
    await expect
      .poll(async () =>
        page.locator(".djs-element.djs-shape[data-element-id]").count(),
      )
      .toBe(beforePaste + 1);

    await rightClickElement(page, "Task_3");
    await menuItem(page, "Delete").click();
    await expect(
      page.locator('.djs-element[data-element-id="Task_3"]'),
    ).toHaveCount(0);
    await toolbarButton(page, UNDO_LABEL).click();
    await expect(
      page.locator('.djs-element[data-element-id="Task_3"]'),
    ).toHaveCount(1);

    await rightClickElement(page, "Task_2");
    await menuItem(page, "Rename").click();
    await expect(page.locator(".djs-direct-editing-content")).toBeVisible();
    await page.keyboard.press("ControlOrMeta+A");
    await page.keyboard.type("Approved");
    await page.keyboard.press("Enter");
    await expect(
      page.locator('.djs-element[data-element-id="Task_2"]'),
    ).toContainText("Approved");

    await rightClickElement(page, "Task_1");
    await menuItem(page, "Change type…").click();
    await expect(page.locator(".djs-popup")).toBeVisible();
    await expect(page.locator(".djs-popup")).toContainText("Change element");
    await page.locator(".djs-popup li.entry", { hasText: "User task" }).click();
    await page.getByRole("button", { name: "Apply to note" }).click();
    const replaceSave = (await posted(page))
      .filter((m) => m.type === "modelerPanelSave")
      .pop();
    expect(String(replaceSave?.content)).toContain(
      '<bpmn:userTask id="Task_1"',
    );
    await expect(
      page.locator('.djs-element[data-element-id="Task_1"]'),
    ).toBeVisible();

    const beforeAppend = await page
      .locator(".djs-element.djs-shape[data-element-id]")
      .count();
    await rightClickElement(page, "Task_1");
    await menuItem(page, "Append").click();
    await menuItem(page, "Append end event").click();
    await page.keyboard.press("Escape");
    await expect
      .poll(async () =>
        page.locator(".djs-element.djs-shape[data-element-id]").count(),
      )
      .toBe(beforeAppend + 1);

    await rightClickElement(page, "Task_1");
    await menuItem(page, "Color").click();
    await expect(page.locator(".ui-menu-floating .ui-menu-swatch")).toHaveCount(
      7,
    );
    await menuItem(page, "Green").click();
    expect(await colorOf(page, "Task_1")).toBe("rgb(220, 252, 231)");

    await rightClickElement(page, "Task_1");
    await menuItem(page, "Link").click();
    await expect(menuItem(page, "Edit link…")).toBeVisible();
    await menuItem(page, "Open link").click();
    expect(await posted(page)).toContainEqual({
      type: "openExternalLink",
      url: "https://example.com/review",
    });
    await rightClickElement(page, "Task_1");
    await menuItem(page, "Link").click();
    await menuItem(page, "Remove link").click();
    await expect(page.locator(".bpmn-link-badge")).toHaveCount(0);
    await rightClickElement(page, "Task_1");
    await menuItem(page, "Link").click();
    await menuItem(page, "Edit link…").click();
    await expect(
      page.locator('.ui-popover[aria-label="Element link"]'),
    ).toBeVisible();
    await page.keyboard.press("Escape");

    await rightClickElement(page, "Task_1");
    await menuItem(page, "Size…").click();
    await expect(
      page.locator('.ui-popover[aria-label="Element size"]'),
    ).toBeVisible();
    await page.getByLabel("Width (px)").fill("160");
    await page.getByRole("button", { name: "Apply", exact: true }).click();
    await expect
      .poll(async () => (await elementBox(page, "Task_1")).width)
      .toBe(160);
  });

  test("context menu arranges selections, drives the canvas menu and covers every element family", async ({
    page,
  }) => {
    await gotoPanel(page);
    await selectElements(page, ["Task_1", "Task_2", "Task_3"]);
    await rightClickElement(page, "Task_1");
    await expect(openMenu(page, "Selection actions")).toBeVisible();
    await expect(menuItem(page, "Rename")).toHaveCount(0);
    await expect(menuItem(page, "Size…")).toHaveCount(0);
    await menuItem(page, "Align").click();
    await menuItem(page, "Align top").click();
    expect((await elementBox(page, "Task_2")).y).toBe(110);
    await toolbarButton(page, UNDO_LABEL).click();

    await selectElements(page, ["Task_1", "Task_2"]);
    await rightClickElement(page, "Task_1");
    await expect(menuItem(page, "Distribute horizontally")).toHaveAttribute(
      "aria-disabled",
      "true",
    );
    await closeMenu(page);

    await rightClickCanvas(page);
    await expect(openMenu(page, "Canvas actions")).toBeVisible();
    await expect(menuItem(page, "Grid snapping")).toHaveAttribute(
      "aria-checked",
      "true",
    );
    await menuItem(page, "Grid snapping").click();
    await expect(toolbarButton(page, GRID_LABEL)).toHaveAttribute(
      "aria-pressed",
      "false",
    );
    await rightClickCanvas(page);
    await expect(menuItem(page, "Grid snapping")).toHaveAttribute(
      "aria-checked",
      "false",
    );
    await menuItem(page, "Select all").click();
    await expect(toolbarButton(page, "Size")).toBeDisabled();
    await rightClickCanvas(page);
    await menuItem(page, "Fit diagram").click();
    await rightClickCanvas(page);
    await menuItem(page, "Reset zoom to 100%").click();
    await expect(page.locator(".bpmn-toolbar-zoom")).toHaveText("100%");

    await gotoPanel(page, `${PAGE_URL}#types`);
    const families: Array<[string, string, string[]]> = [
      ["Start_1", "Event actions", ["Append", "Size…", "Change type…"]],
      ["Gateway_1", "Gateway actions", ["Append", "Change type…"]],
      [
        "SubProcess_1",
        "Sub-process actions",
        ["Collapse sub-process", "Append"],
      ],
      [
        "DataObject_1",
        "Data reference actions",
        ["Change type…", "Add text annotation"],
      ],
      ["Annotation_1", "Annotation actions", ["Edit text", "Size…"]],
      ["Group_1", "Group actions", ["Rename", "Size…"]],
      [
        "Flow_2",
        "Sequence flow actions",
        ["Change flow type…", "Add text annotation"],
      ],
      [
        "MessageFlow_1",
        "Connection actions",
        ["Rename", "Add text annotation"],
      ],
      ["Association_1", "Connection actions", ["Color", "Link"]],
    ];
    for (const [id, label, items] of families) {
      await rightClickElement(page, id);
      await expect(openMenu(page, label)).toBeVisible();
      for (const item of items)
        await expect(menuItem(page, item)).toBeVisible();
      await closeMenu(page);
    }
    await rightClickElement(page, "Gateway_1");
    await expect(menuItem(page, "Size…")).toHaveCount(0);
    await closeMenu(page);
    await rightClickElement(page, "Association_1");
    await expect(menuItem(page, "Rename")).toHaveCount(0);
    await expect(menuItem(page, "Add text annotation")).toHaveCount(0);
    await closeMenu(page);

    await rightClickElement(page, "Participant_1", 0.02, 0.5);
    await expect(openMenu(page, "Pool actions")).toBeVisible();
    await expect(menuItem(page, "Collapse pool")).toBeVisible();
    await expect(menuItem(page, "Add lane below")).toBeVisible();
    await expect(menuItem(page, "Divide into two lanes")).toBeVisible();
    const lanesBefore = await page
      .locator('[data-element-id^="Lane_"]')
      .count();
    await menuItem(page, "Add lane below").click();
    await expect
      .poll(async () => page.locator('[data-element-id^="Lane_"]').count())
      .toBe(lanesBefore + 1);
    await toolbarButton(page, UNDO_LABEL).click();

    await rightClickElement(page, "Lane_1", 0.02, 0.8);
    await expect(openMenu(page, "Lane actions")).toBeVisible();
    await expect(menuItem(page, "Add lane above")).toBeVisible();
    await expect(menuItem(page, "Change type…")).toHaveCount(0);
    await closeMenu(page);

    await rightClickElement(page, "SubProcess_1");
    await menuItem(page, "Collapse sub-process").click();
    await rightClickElement(page, "SubProcess_1");
    await expect(openMenu(page, "Sub-process actions")).toBeVisible();
    await expect(menuItem(page, "Expand sub-process")).toBeVisible();
    await closeMenu(page);
  });

  test("context menu is keyboard accessible, restores canvas focus and renders in dark mode", async ({
    page,
  }) => {
    await gotoPanel(page);
    await rightClickElement(page, "Task_1");
    await expect(openMenu(page, "Task actions")).toBeVisible();
    const focused = await page.evaluate(
      () => document.activeElement?.closest(".ui-menu-floating") !== null,
    );
    expect(focused).toBe(true);
    await page.keyboard.press("ArrowDown");
    const nextFocused = await page.evaluate(() =>
      document.activeElement?.textContent?.trim(),
    );
    expect(nextFocused).toContain("Copy");
    await page.keyboard.press("Escape");
    await expect(page.locator(".ui-menu-floating")).toHaveCount(0);
    const focusReturned = await page.evaluate(
      () => document.activeElement?.closest("#bpmn-canvas") !== null,
    );
    expect(focusReturned).toBe(true);

    await page.evaluate(() => {
      document.documentElement.setAttribute("data-theme", "dark");
      document.body.setAttribute("data-theme", "dark");
    });
    await rightClickElement(page, "Task_1");
    await expect(openMenu(page, "Task actions")).toBeVisible();
    await menuItem(page, "Color").click();
    await expect(page.locator(".ui-menu-floating .ui-menu-swatch")).toHaveCount(
      7,
    );
    await page.keyboard.press("Escape");
    await page.keyboard.press("Escape");
  });

  test("toolbar stays accessible, wraps without overflow and returns focus", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 900, height: 720 });
    await page.goto(PAGE_URL);
    await page.waitForSelector("#bpmn-canvas .djs-element", {
      timeout: LOAD_TIMEOUT,
    });
    const overflow = await page.locator(".bpmn-toolbar").evaluate((el) => ({
      scrollWidth: el.scrollWidth,
      clientWidth: el.clientWidth,
    }));
    expect(overflow.scrollWidth).toBeLessThanOrEqual(overflow.clientWidth + 1);

    await clickElement(page, "Task_1");
    await toolbarButton(page, "Link").click();
    await expect(page.getByLabel("Link target")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByLabel("Link target")).toBeHidden();
    const focusedText = await page.evaluate(
      () => document.activeElement?.textContent ?? "",
    );
    expect(focusedText).toContain("Link");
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

    await clickElement(page, "Task_1");
    await toolbarButton(page, "Color").click();
    await page.getByRole("button", { name: "Blue", exact: true }).click();
    await expect(tag).toHaveText("Unsaved");
    await expect(save).toBeEnabled();
    await expect
      .poll(async () =>
        (await posted(page)).some(
          (m) => m.type === "modelerDocumentChanged" && m.format === "bpmn",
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
    expect(request?.format).toBe("bpmn");
    expect(String(request?.content)).toContain("<bpmn:definitions");
    await expect(save).toBeDisabled();

    await page.evaluate(
      ({ requestId }) =>
        window.dispatchEvent(
          new MessageEvent("message", {
            data: {
              type: "modelerDocumentSaveResult",
              format: "bpmn",
              requestId,
              ok: true,
            },
          }),
        ),
      { requestId: String(request?.requestId) },
    );
    await expect(tag).toHaveText("Saved");
    await expect(save).toBeDisabled();

    await clickElement(page, "Task_2");
    await toolbarButton(page, "Color").click();
    await page.getByRole("button", { name: "Green", exact: true }).click();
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
              format: "bpmn",
              requestId,
              ok: false,
              error: "permission denied",
            },
          }),
        ),
      { requestId: String(failed?.requestId) },
    );
    await expect(tag).toHaveText("Unsaved");
    const alert = page.locator(".ui-inline-error");
    await expect(alert).toContainText("The diagram could not be saved");
    await expect(alert).toContainText("permission denied");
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

  test("captures a fresh BPMN file save toolbar screenshot when requested", async ({
    page,
  }) => {
    test.skip(
      process.env.FLOW_ACCEPTANCE_CAPTURE !== "1",
      "set FLOW_ACCEPTANCE_CAPTURE=1 to refresh harness screenshots",
    );
    await gotoPanel(page, `${PAGE_URL}#file`);
    await clickElement(page, "Task_1");
    await toolbarButton(page, "Color").click();
    await page.getByRole("button", { name: "Blue", exact: true }).click();
    await page.keyboard.press("Escape");
    await expect(page.locator(".ui-panel-shell-tag")).toHaveText("Unsaved");
    await capture(
      page,
      "bpmn-file-save-toolbar.png",
      path.resolve(
        "specs/281-diagram-save-treatment/acceptance/diagram-save-treatment",
      ),
    );
  });

  test("captures fresh context menu frame screenshots when requested", async ({
    page,
  }) => {
    test.skip(
      process.env.FLOW_ACCEPTANCE_CAPTURE !== "1",
      "set FLOW_ACCEPTANCE_CAPTURE=1 to refresh harness screenshots",
    );

    await gotoPanel(page);
    await rightClickElement(page, "Task_1");
    await capture(page, "bpmn-element-context-menu.png", MENU_SCREENSHOT_DIR);
    await closeMenu(page);
    await rightClickElement(page, "Task_1");
    await menuItem(page, "Append").click();
    await capture(
      page,
      "bpmn-append-and-color-submenus.png",
      MENU_SCREENSHOT_DIR,
    );
    await closeMenu(page);
    await closeMenu(page);

    await gotoPanel(page, `${PAGE_URL}#types`);
    await rightClickElement(page, "Start_1");
    await capture(
      page,
      "bpmn-event-and-gateway-menus.png",
      MENU_SCREENSHOT_DIR,
    );
    await closeMenu(page);
    await rightClickElement(page, "SubProcess_1");
    await capture(
      page,
      "bpmn-subprocess-context-menu.png",
      MENU_SCREENSHOT_DIR,
    );
    await closeMenu(page);
    await rightClickElement(page, "Participant_1", 0.02, 0.5);
    await capture(page, "bpmn-pool-and-lane-menus.png", MENU_SCREENSHOT_DIR);
    await closeMenu(page);
    await rightClickElement(page, "DataObject_1");
    await capture(
      page,
      "bpmn-data-annotation-group-menus.png",
      MENU_SCREENSHOT_DIR,
    );
    await closeMenu(page);

    await gotoPanel(page);
    await rightClickElement(page, "Flow_2");
    await capture(page, "bpmn-connection-menus.png", MENU_SCREENSHOT_DIR);
    await closeMenu(page);
    await selectElements(page, ["Task_1", "Task_2", "Task_3"]);
    await rightClickElement(page, "Task_1");
    await capture(
      page,
      "bpmn-multi-selection-context-menu.png",
      MENU_SCREENSHOT_DIR,
    );
    await closeMenu(page);
    await rightClickCanvas(page);
    await capture(page, "bpmn-canvas-context-menu.png", MENU_SCREENSHOT_DIR);
    await closeMenu(page);
    await rightClickElement(page, "StartEvent_1");
    await menuItem(page, "Change type…").click();
    await expect(page.locator(".djs-popup")).toBeVisible();
    await capture(
      page,
      "bpmn-change-type-popup-and-labels.png",
      MENU_SCREENSHOT_DIR,
    );
  });

  test("captures fresh frame screenshots when requested", async ({ page }) => {
    test.skip(
      process.env.FLOW_ACCEPTANCE_CAPTURE !== "1",
      "set FLOW_ACCEPTANCE_CAPTURE=1 to refresh harness screenshots",
    );

    await gotoPanel(page);
    await selectElements(page, ["Task_1", "Task_2", "Task_3"]);
    await capture(page, "bpmn-selection-toolbar.png");

    await gotoPanel(page);
    await clickElement(page, "Task_1");
    await toolbarButton(page, "Color").click();
    await page.getByRole("button", { name: "Blue", exact: true }).click();
    await page.evaluate(() => {
      document.documentElement.setAttribute("data-theme", "dark");
      document.body.setAttribute("data-theme", "dark");
    });
    await capture(page, "bpmn-color-and-theme.png");

    await gotoPanel(page);
    await clickElement(page, "Task_1");
    await toolbarButton(page, "Link").click();
    await capture(page, "bpmn-element-links.png");

    await gotoPanel(page);
    await clickElement(page, "Task_1");
    await toolbarButton(page, "Size").click();
    await expect(page.getByLabel("Width (px)")).toHaveValue("100");
    await capture(page, "bpmn-resize-and-spacing.png");

    await gotoPanel(page);
    await toolbarButton(page, "Fit diagram").click();
    await capture(page, "bpmn-canvas-controls.png");
  });
});
