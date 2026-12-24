/**
 * Drawing preview size, in a real browser (spec 151).
 *
 * Layout is what these two bugs were about, and jsdom has none: a tall drawing
 * must show at its full height with no scrollbar, and the resize handle must
 * be able to enlarge the drawing again after it was made smaller (the block
 * hugs its content, so a parent-based maximum shrank together with it).
 */

import { test, expect, Page } from "@playwright/test";

interface Api {
  isReady(): boolean;
  setMarkdown(md: string): void;
}
type HarnessWindow = Window & { editorAPI?: Api };

const PAGE = "/syntax-roundtrip.html";

// A tall drawing: natural 600 x 1500 (aspect 2.5).
const SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" width="600" height="1500" viewBox="0 0 600 1500">' +
  '<rect width="600" height="1500" fill="#cde"/><circle cx="300" cy="750" r="200" fill="#a33"/></svg>';
const DRAWING = JSON.stringify({
  type: "excalidraw",
  version: 2,
  elements: [{ id: "a" }],
  __svgPreview: SVG,
});
const MD = "# Tall drawing\n\n```drawing\n" + DRAWING + "\n```\n\nAfter.\n";

async function open(page: Page): Promise<void> {
  await page.goto(PAGE);
  await page.waitForFunction(
    () => (window as HarnessWindow).editorAPI?.isReady() === true,
    undefined,
    { timeout: 10_000 },
  );
  await page.evaluate(
    (md) => (window as HarnessWindow).editorAPI?.setMarkdown(md),
    MD,
  );
  await page.waitForSelector(".drawing-block-svg-preview svg");
}

const widthOf = (page: Page) =>
  page.evaluate(
    () =>
      document
        .querySelector(".drawing-block-svg-preview")!
        .getBoundingClientRect().width,
  );

test.describe("drawing preview size", () => {
  test("shows no persistent double-click hint", async ({ page }) => {
    await open(page);
    const tooltip = page.locator(".drawing-block-tooltip");
    await expect(tooltip).toHaveText("");
    await expect(tooltip).toHaveCSS("opacity", "0");
    await page.locator(".drawing-block-wrapper").hover();
    await expect(tooltip).toHaveCSS("opacity", "0");
  });

  test("a tall drawing shows in full, with no scrollbar anywhere around it", async ({
    page,
  }) => {
    await open(page);
    const info = await page.evaluate(() => {
      const preview = document.querySelector<HTMLElement>(
        ".drawing-block-svg-preview",
      )!;
      const svg = preview.querySelector("svg")!;
      const pr = preview.getBoundingClientRect();
      const sr = svg.getBoundingClientRect();
      const scrollers: string[] = [];
      for (
        let el: Element | null = svg;
        el && !el.classList.contains("ProseMirror");
        el = el.parentElement
      ) {
        const o = getComputedStyle(el).overflowY;
        if (
          (o === "auto" || o === "scroll") &&
          el.scrollHeight > el.clientHeight + 1
        ) {
          scrollers.push(el.className || el.tagName);
        }
      }
      return {
        pw: pr.width,
        ph: pr.height,
        sw: sr.width,
        sh: sr.height,
        scrollers,
      };
    });
    expect(info.scrollers).toEqual([]);
    // Full height: the SVG is as tall as its aspect ratio demands (2.5 x width).
    expect(info.sh).toBeGreaterThan(info.sw * 2.45);
    expect(info.ph).toBeGreaterThanOrEqual(info.sh - 1);
  });

  test("can shrink and then grow again, by keyboard", async ({ page }) => {
    await open(page);
    const handle = page.locator(".width-resize-handle");
    await handle.focus();
    const start = await widthOf(page);
    for (let i = 0; i < 3; i++) await page.keyboard.press("Shift+ArrowLeft");
    const shrunk = await widthOf(page);
    expect(shrunk).toBeLessThan(start);
    for (let i = 0; i < 6; i++) await page.keyboard.press("Shift+ArrowRight");
    const grown = await widthOf(page);
    expect(grown).toBeGreaterThan(shrunk + 100);
    // It may be made larger than its natural 600px, up to the editor column.
    for (let i = 0; i < 10; i++) await page.keyboard.press("Shift+ArrowRight");
    expect(await widthOf(page)).toBeGreaterThan(600);
  });

  test("can shrink and then grow again, by dragging the corner", async ({
    page,
  }) => {
    await open(page);
    const preview = page.locator(".drawing-block-svg-preview");
    await preview.hover();
    const drag = async (dx: number) => {
      // The handle is at the bottom of a 1500px-tall drawing: bring it on screen.
      await page.locator(".width-resize-handle").scrollIntoViewIfNeeded();
      await preview.hover();
      await page.locator(".width-resize-handle").scrollIntoViewIfNeeded();
      const box = (await page.locator(".width-resize-handle").boundingBox())!;
      const x = box.x + box.width / 2;
      const y = box.y + box.height / 2;
      await page.mouse.move(x, y);
      await page.mouse.down();
      await page.mouse.move(x + dx, y, { steps: 8 });
      await page.mouse.up();
    };
    const start = await widthOf(page);
    await drag(-250);
    const shrunk = await widthOf(page);
    expect(shrunk).toBeLessThan(start - 100);
    await drag(300);
    const grown = await widthOf(page);
    expect(grown).toBeGreaterThan(shrunk + 100);
  });
});
