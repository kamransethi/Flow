/**
 * Diagram viewer tab (spec 170) — Playwright tests.
 *
 * Drives the real `src/webview/diagram-viewer-panel/index.ts` bundle with the
 * init payload the host writes into the page: a 4000×3000 SVG snapshot.
 * Opening the tab from a card is covered by Jest (handler + card routing).
 */

import { test, expect, Page } from "@playwright/test";

const PAGE_URL = "/diagram-viewer.html";

async function open(page: Page) {
  await page.setViewportSize({ width: 1000, height: 700 });
  await page.goto(PAGE_URL);
  await page.waitForSelector(".diagram-viewer-canvas svg");
}

const readout = (page: Page) =>
  page.locator(".diagram-viewer-readout .ui-button-label");

test.describe("diagram viewer @smoke", () => {
  test("opens fitted, with active content stripped and no minimap", async ({
    page,
  }) => {
    await open(page);
    const text = await readout(page).textContent();
    expect(parseInt(text ?? "", 10)).toBeLessThan(100);
    await expect(page.locator(".diagram-viewer-minimap")).toBeHidden();
    expect(
      await page.evaluate(
        () => (window as unknown as { __pwned?: boolean }).__pwned,
      ),
    ).toBeUndefined();
    expect(
      await page.locator(".diagram-viewer-canvas svg").getAttribute("onload"),
    ).toBeNull();
  });

  test("100% shows the drawing at natural size with the minimap", async ({
    page,
  }) => {
    await open(page);
    await page.locator(".diagram-viewer-viewport").focus();
    await page.keyboard.press("0");
    await expect(readout(page)).toHaveText("100%");
    const svg = page.locator(".diagram-viewer-canvas svg");
    expect(await svg.getAttribute("width")).toBe("4000");
    await expect(page.locator(".diagram-viewer-minimap")).toBeVisible();
    const rect = await page
      .locator(".diagram-viewer-minimap-rect")
      .boundingBox();
    const map = await page
      .locator(".diagram-viewer-minimap-inner")
      .boundingBox();
    expect(rect && map).toBeTruthy();
    // The visible area is a small part of the whole drawing.
    expect(rect!.width).toBeLessThan(map!.width / 2);
  });

  test("100% shows native horizontal and vertical scrollbars", async ({
    page,
  }) => {
    await open(page);
    const viewport = page.locator(".diagram-viewer-viewport");
    await viewport.focus();
    await page.keyboard.press("0");
    const metrics = await viewport.evaluate((el) => ({
      scrollWidth: el.scrollWidth,
      clientWidth: el.clientWidth,
      scrollHeight: el.scrollHeight,
      clientHeight: el.clientHeight,
    }));
    expect(metrics.scrollWidth).toBeGreaterThan(metrics.clientWidth);
    expect(metrics.scrollHeight).toBeGreaterThan(metrics.clientHeight);
  });

  test("dragging pans, F fits again", async ({ page }) => {
    await open(page);
    const viewport = page.locator(".diagram-viewer-viewport");
    await viewport.focus();
    await page.keyboard.press("0");
    await page.mouse.move(500, 400);
    await page.mouse.down();
    await page.mouse.move(300, 250, { steps: 4 });
    await page.mouse.up();
    const scroll = await viewport.evaluate((el) => ({
      left: el.scrollLeft,
      top: el.scrollTop,
    }));
    expect(scroll.left).toBeGreaterThan(0);
    expect(scroll.top).toBeGreaterThan(0);
    await page.keyboard.press("f");
    await expect(page.locator(".diagram-viewer-minimap")).toBeHidden();
    expect(await viewport.evaluate((el) => el.scrollLeft + el.scrollTop)).toBe(
      0,
    );
  });

  test("Edit source applies the edited source back to the note (spec 215)", async ({
    page,
  }) => {
    await open(page);
    await page.getByRole("button", { name: "Edit source" }).click();
    const textarea = page.locator(".diagram-viewer-source-editor");
    await expect(textarea).toHaveValue("a -> b");
    await textarea.fill("x -> y");
    const posted = await page.waitForFunction(() => {
      const list = (
        window as unknown as { __posted: Array<Record<string, unknown>> }
      ).__posted;
      return list.find((m) => m.type === "cliDiagramRender") ?? null;
    });
    const request = (await posted.jsonValue()) as { requestId: string };
    await page.evaluate((requestId) => {
      window.dispatchEvent(
        new MessageEvent("message", {
          data: {
            type: "cliDiagramRendered",
            requestId,
            result: {
              ok: true,
              svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 100"><rect width="200" height="100" fill="#eef"/></svg>',
            },
          },
        }),
      );
    }, request.requestId);
    await expect(page.locator(".diagram-viewer-canvas svg")).toHaveAttribute(
      "viewBox",
      "0 0 200 100",
    );
    await page.getByRole("button", { name: "Apply to note" }).click();
    const applied = await page.evaluate(() => {
      const list = (
        window as unknown as { __posted: Array<Record<string, unknown>> }
      ).__posted;
      return list.find((m) => m.type === "diagramViewerApply") ?? null;
    });
    expect(applied).toMatchObject({
      kind: "d2",
      index: 1,
      source: "x -> y",
      expectedSource: "a -> b",
    });
    // The pane stays open until the owning editor confirms the apply.
    await expect(page.locator(".diagram-viewer-source")).toHaveCount(1);
    await page.evaluate(() => {
      window.dispatchEvent(
        new MessageEvent("message", {
          data: {
            type: "diagramViewerApplyResult",
            kind: "d2",
            index: 1,
            ok: true,
          },
        }),
      );
    });
    await expect(page.locator(".diagram-viewer-source")).toHaveCount(0);
  });

  test("a failed Apply to note keeps the source pane and explains why", async ({
    page,
  }) => {
    await open(page);
    await page.getByRole("button", { name: "Edit source" }).click();
    await page.locator(".diagram-viewer-source-editor").fill("x -> y");
    await page.getByRole("button", { name: "Apply to note" }).click();
    await page.evaluate(() => {
      window.dispatchEvent(
        new MessageEvent("message", {
          data: {
            type: "diagramViewerApplyResult",
            kind: "d2",
            index: 1,
            ok: false,
          },
        }),
      );
    });
    await expect(page.locator(".diagram-viewer-source")).toHaveCount(1);
    await expect(page.locator(".diagram-viewer-source-status")).toContainText(
      "Could not apply the edit to the note",
    );
  });

  test("Cancel leaves the original drawing in place (spec 215)", async ({
    page,
  }) => {
    await open(page);
    await page.getByRole("button", { name: "Edit source" }).click();
    const textarea = page.locator(".diagram-viewer-source-editor");
    await textarea.fill("broken");
    await page.getByRole("button", { name: "Cancel" }).click();
    await expect(page.locator(".diagram-viewer-source")).toHaveCount(0);
    await expect(page.locator(".diagram-viewer-canvas svg")).toHaveAttribute(
      "viewBox",
      "0 0 4000 3000",
    );
  });

  test("clicking the minimap centres the view there", async ({ page }) => {
    await open(page);
    await page.locator(".diagram-viewer-viewport").focus();
    await page.keyboard.press("0");
    const map = await page
      .locator(".diagram-viewer-minimap-inner")
      .boundingBox();
    await page.mouse.click(
      map!.x + map!.width * 0.92,
      map!.y + map!.height * 0.92,
    );
    // The orange node near the bottom-right corner is now on screen.
    const node = await page.locator("#far-node").first().boundingBox();
    expect(node).toBeTruthy();
    expect(node!.x).toBeLessThan(1000);
    expect(node!.y).toBeLessThan(700);
    expect(node!.x + node!.width).toBeGreaterThan(0);
  });

  test("the zoom menu sets a preset", async ({ page }) => {
    await open(page);
    await page.locator(".diagram-viewer-readout").click();
    await page.getByRole("menuitemradio", { name: "200%" }).click();
    await expect(readout(page)).toHaveText("200%");
  });
});
