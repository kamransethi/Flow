/**
 * Block menu, "+" handle and slash menu in a real browser.
 *
 * Uses block-menu.html: TipTap with the production margin handle, the slash
 * menu and the block menu. The Jest suites cover the menus' logic; this checks
 * what jsdom cannot: hover placement, a real drag versus a click on the grip,
 * and that focus stays in the editor.
 */

import { test, expect, Page } from "@playwright/test";
import type { BlockMenuHarnessApi } from "./harness/block-menu-harness";

const PAGE = "/block-menu.html";

type HarnessWindow = { editorAPI: BlockMenuHarnessApi };

async function open(page: Page, html?: string): Promise<void> {
  await page.goto(PAGE);
  await page.waitForFunction(
    () => (window as unknown as HarnessWindow).editorAPI?.isReady(),
    undefined,
    {
      timeout: 10_000,
    },
  );
  if (html) {
    await page.evaluate(
      (h) => (window as unknown as HarnessWindow).editorAPI.setHtml(h),
      html,
    );
  }
}

const blocks = (page: Page) =>
  page.evaluate(() =>
    (window as unknown as HarnessWindow).editorAPI.getBlocks(),
  );

async function hoverBlock(page: Page, index: number): Promise<void> {
  const block = page.locator("#editor .ProseMirror > *").nth(index);
  const box = await block.boundingBox();
  await page.mouse.move(box!.x + 20, box!.y + box!.height / 2);
  await expect(page.locator(".ui-block-handle")).toBeVisible();
}

test.describe("margin handle", () => {
  test("shows a plus and a grip beside the hovered block", async ({ page }) => {
    await open(page);
    await hoverBlock(page, 1);

    const handle = page.locator(".ui-block-handle");
    await expect(handle.locator(".ui-block-handle-add")).toBeVisible();
    await expect(handle.locator(".ui-block-handle-grip")).toBeVisible();

    const handleBox = await handle.boundingBox();
    const blockBox = await page
      .locator("#editor .ProseMirror > p")
      .nth(1)
      .boundingBox();
    expect(handleBox!.x + handleBox!.width).toBeLessThanOrEqual(
      blockBox!.x + 1,
    );
  });

  test("plus opens the block menu and inserts after the hovered block", async ({
    page,
  }) => {
    await open(page);
    await hoverBlock(page, 0);

    await page.locator(".ui-block-handle-add").click();
    const menu = page.locator(".ui-block-menu");
    await expect(menu).toBeVisible();
    await expect(menu.locator(".ui-block-menu-input")).toBeFocused();

    await page.keyboard.type("h2");
    await expect(
      menu.locator('[aria-selected="true"] .ui-block-menu-label'),
    ).toHaveText("Heading 2");
    await page.keyboard.press("Enter");

    await expect(menu).toBeHidden();
    expect(await blocks(page)).toEqual([
      "paragraph:First",
      "heading2:",
      "paragraph:Second",
      "paragraph:Third",
    ]);
    await expect(page.locator("#editor .ProseMirror")).toBeFocused();
  });

  test("escape closes the menu and leaves the document unchanged", async ({
    page,
  }) => {
    await open(page);
    await hoverBlock(page, 1);

    await page.locator(".ui-block-handle-add").click();
    await page.keyboard.press("Escape");

    await expect(page.locator(".ui-block-menu")).toBeHidden();
    expect(await blocks(page)).toEqual([
      "paragraph:First",
      "paragraph:Second",
      "paragraph:Third",
    ]);
  });

  test("a click on the grip opens the block options with Delete last", async ({
    page,
  }) => {
    await open(page);
    await hoverBlock(page, 1);

    await page.locator(".ui-block-handle-grip").click();

    // The delete label is "Delete block" (spec 139 AC 22).
    const items = page.locator('[role="menu"] .ui-menu-text');
    await expect(items).toHaveText([
      "Turn into",
      "Duplicate",
      "Move up",
      "Move down",
      "Copy link to block",
      "Delete block",
    ]);
    await expect(
      page.locator('[role="menu"] .ui-menu-item').last(),
    ).toHaveClass(/ui-menu-item-danger/);

    await page.locator('[role="menu"] .ui-menu-item-danger').click();
    expect(await blocks(page)).toEqual(["paragraph:First", "paragraph:Third"]);
  });

  test("dragging the grip starts a drag and does not open the menu", async ({
    page,
  }) => {
    await open(page);
    await hoverBlock(page, 0);
    // Headless Chromium does not complete ProseMirror's drop, so this checks
    // the part that is ours: the grip drags and a drag is not a click.
    await page.evaluate(() => {
      (window as unknown as { dragStarted: boolean }).dragStarted = false;
      document.addEventListener("dragstart", () => {
        (window as unknown as { dragStarted: boolean }).dragStarted = true;
      });
    });

    const target = page.locator("#editor .ProseMirror > p").nth(2);
    await page
      .locator(".ui-block-handle-grip")
      .dragTo(target, { targetPosition: { x: 20, y: 6 } });

    expect(
      await page.evaluate(
        () => (window as unknown as { dragStarted: boolean }).dragStarted,
      ),
    ).toBe(true);
    await expect(page.locator('[role="menu"]')).toHaveCount(0);
  });

  test("hides while the selection is dragged out with the mouse", async ({
    page,
  }) => {
    await open(page);
    await hoverBlock(page, 0);

    const box = await page
      .locator("#editor .ProseMirror > p")
      .nth(1)
      .boundingBox();
    await page.mouse.move(box!.x + 5, box!.y + 5);
    await page.mouse.down();
    await page.mouse.move(box!.x + 60, box!.y + 5);

    await expect(page.locator(".ui-block-handle")).toBeHidden();
    await page.mouse.up();
  });
});

test.describe("insert menu", () => {
  test("opens under the caret, as the toolbar Insert menu does", async ({
    page,
  }) => {
    await open(page);
    await page.locator("#editor .ProseMirror > p").first().click();

    await page.evaluate(() =>
      (window as unknown as HarnessWindow).editorAPI.openInsertMenu(),
    );

    const menu = page.locator(".ui-block-menu");
    await expect(menu).toBeVisible();
    await expect(menu.locator(".ui-block-menu-group").first()).toBeVisible();
    await page.keyboard.type("zzzzqqq");
    await expect(menu.locator(".ui-empty-state")).toBeVisible();
  });
});

test.describe("slash menu", () => {
  test("rows keep their full height so label and description do not overlap", async ({
    page,
  }) => {
    await open(page, "<p></p>");
    await page.locator("#editor .ProseMirror").click();
    await page.keyboard.type("/");

    const row = page.locator(".slash-command-item").first();
    await expect(row.locator(".ui-block-menu-icon svg")).toBeVisible();
    const rowBox = await row.boundingBox();
    const labelBox = await row.locator(".ui-block-menu-label").boundingBox();
    const descBox = await row
      .locator(".ui-block-menu-description")
      .boundingBox();
    expect(labelBox!.y + labelBox!.height).toBeLessThanOrEqual(descBox!.y + 1);
    expect(descBox!.y + descBox!.height).toBeLessThanOrEqual(
      rowBox!.y + rowBox!.height + 1,
    );
  });

  test("lists the registry catalogue and inserts the chosen block", async ({
    page,
  }) => {
    await open(page, "<p></p>");
    await page.locator("#editor .ProseMirror").click();

    await page.keyboard.type("/");
    const menu = page.locator(".slash-command-menu");
    await expect(menu).toBeVisible();
    await expect(menu.locator(".ui-block-menu-group").first()).toBeVisible();
    await expect(
      menu.locator(".slash-command-item .ui-block-menu-description").first(),
    ).toBeVisible();

    await page.keyboard.type("h2");
    await expect(menu.locator(".is-selected .ui-block-menu-label")).toHaveText(
      "Heading 2",
    );
    await page.keyboard.press("Enter");

    await expect(menu).toBeHidden();
    // StarterKit's trailing-node rule adds the empty paragraph after a heading.
    expect(await blocks(page)).toEqual(["heading2:", "paragraph:"]);
    await expect(page.locator("#editor .ProseMirror")).toBeFocused();
  });
});
