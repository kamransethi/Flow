/**
 * Shared text-diagram workbench for inline fixtures (spec 276): split
 * preview/source, pan/zoom/minimap, live preview, Apply to note, close guard
 * and keyboard/aria-live accessibility.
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

async function replyCli(
  page: Page,
  source: string,
  result: unknown = {
    ok: true,
    svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 100"><rect width="200" height="100" fill="#eef"/></svg>',
  },
) {
  const posted = await page.waitForFunction((wanted) => {
    const list = (
      window as unknown as { __posted: Array<Record<string, unknown>> }
    ).__posted;
    return (
      list.find((m) => m.type === "cliDiagramRender" && m.source === wanted) ??
      null
    );
  }, source);
  const request = (await posted.jsonValue()) as { requestId: string };
  await page.evaluate(
    ({ requestId, result }) => {
      window.dispatchEvent(
        new MessageEvent("message", {
          data: { type: "cliDiagramRendered", requestId, result },
        }),
      );
    },
    { requestId: request.requestId, result },
  );
}

test.describe("text-diagram workbench @smoke", () => {
  test("opens in split mode, fitted, with active content stripped", async ({
    page,
  }) => {
    await open(page);
    const text = await readout(page).textContent();
    expect(parseInt(text ?? "", 10)).toBeLessThan(100);
    await expect(page.locator(".diagram-viewer-minimap")).toBeHidden();
    await expect(page.locator(".cli-diagram-source-pane")).toBeVisible();
    await expect(page.locator(".cli-diagram-source")).toHaveValue("a -> b");
    expect(
      await page.evaluate(
        () => (window as unknown as { __pwned?: boolean }).__pwned,
      ),
    ).toBeUndefined();
    expect(
      await page.locator(".diagram-viewer-canvas svg").getAttribute("onload"),
    ).toBeNull();
  });

  test("100% shows natural size with the minimap and scrollbars", async ({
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
    expect(rect!.width).toBeLessThan(map!.width / 2);
    const viewport = page.locator(".diagram-viewer-viewport");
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
    await page.mouse.move(700, 400);
    await page.mouse.down();
    await page.mouse.move(500, 250, { steps: 4 });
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

  test("live preview and Apply to note post a guarded save and announce saved", async ({
    page,
  }) => {
    await open(page);
    const textarea = page.locator(".cli-diagram-source");
    await textarea.fill("x -> y");
    await expect(page.locator(".text-workbench-status")).toHaveText(
      "Unsaved changes",
    );
    await replyCli(page, "x -> y");
    await expect(page.locator(".diagram-viewer-canvas svg")).toHaveAttribute(
      "viewBox",
      "0 0 200 100",
    );
    await page.getByRole("button", { name: "Apply to note" }).click();
    const applied = await page.evaluate(() => {
      const list = (
        window as unknown as { __posted: Array<Record<string, unknown>> }
      ).__posted;
      return list.find((m) => m.type === "textDiagramSave") ?? null;
    });
    expect(applied).toMatchObject({
      text: "x -> y",
      expectedSource: "a -> b",
    });
    await page.evaluate(() => {
      window.dispatchEvent(
        new MessageEvent("message", {
          data: {
            type: "textDiagramSaved",
            ok: true,
            savedText: "x -> y",
          },
        }),
      );
    });
    await expect(page.locator(".text-workbench-status")).toHaveText("Saved");
    await expect(page.locator(".text-workbench-status")).toHaveAttribute(
      "aria-live",
      "polite",
    );
  });

  test("a failed apply keeps the source editable and explains the conflict", async ({
    page,
  }) => {
    await open(page);
    const textarea = page.locator(".cli-diagram-source");
    await textarea.fill("x -> y");
    await page.getByRole("button", { name: "Apply to note" }).click();
    await page.evaluate(() => {
      window.dispatchEvent(
        new MessageEvent("message", {
          data: {
            type: "textDiagramSaved",
            ok: false,
            conflict: true,
            error: "The note changed. Nothing was saved.",
          },
        }),
      );
    });
    await expect(page.locator(".text-workbench-status")).toHaveText("Conflict");
    await expect(page.locator(".text-workbench-error")).toContainText(
      "Nothing was saved",
    );
    await expect(textarea).toBeEditable();
    await expect(textarea).toHaveValue("x -> y");
  });

  test("Escape cancels the close guard and keyboard save reaches the host", async ({
    page,
  }) => {
    await open(page);
    await page.locator(".cli-diagram-source").fill("x -> y");
    await page.evaluate(() =>
      window.dispatchEvent(new Event("flow:request-close")),
    );
    await expect(page.locator(".text-workbench-close-guard")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.locator(".text-workbench-close-guard")).toBeHidden();

    await page.locator(".diagram-viewer-viewport").focus();
    await page.keyboard.press("ControlOrMeta+s");
    const saved = await page.evaluate(() => {
      const list = (
        window as unknown as { __posted: Array<Record<string, unknown>> }
      ).__posted;
      return list.find((m) => m.type === "textDiagramSave") ?? null;
    });
    expect(saved).toMatchObject({ text: "x -> y" });
  });

  test("Cancel/Discard in the close guard restores the saved source", async ({
    page,
  }) => {
    await open(page);
    const textarea = page.locator(".cli-diagram-source");
    await textarea.fill("broken");
    await page.evaluate(() =>
      window.dispatchEvent(new Event("flow:request-close")),
    );
    await page.getByRole("button", { name: "Discard" }).click();
    await expect(textarea).toHaveValue("a -> b");
    await expect(page.locator(".text-workbench-close-guard")).toBeHidden();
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

  test("header toolbar hosts Save/Apply, Edit in IDE, Copy SVG and the live status", async ({
    page,
  }) => {
    await open(page);
    await expect(page.locator(".text-workbench-savebar")).toHaveCount(0);
    const header = page.locator(".ui-panel-shell-header");
    const apply = header.getByRole("button", {
      name: "Apply to note",
      exact: true,
    });
    await expect(apply).toBeVisible();
    await expect(apply).toHaveAttribute("title", /S\)/);
    const edit = header.getByRole("button", { name: "Edit in IDE" });
    await expect(edit).toBeVisible();
    await expect(edit).toHaveAttribute("title", /Edit in IDE/);
    await expect(
      header.getByRole("button", { name: "Copy SVG" }),
    ).toBeVisible();
    const status = page.locator(".text-workbench-status");
    await expect(status).toBeVisible();
    await expect(status).toHaveText("Saved");
    await expect(status).toHaveAttribute("role", "status");
    await expect(status).toHaveAttribute("aria-live", "polite");
  });

  test("plain wheel zooms at the pointer, persists across reload and Fit resets it", async ({
    page,
  }) => {
    await open(page);
    const viewport = page.locator(".diagram-viewer-viewport");
    await viewport.focus();
    await page.keyboard.press("0");
    await expect(readout(page)).toHaveText("100%");
    const box = await viewport.boundingBox();
    await page.mouse.move(box!.x + box!.width / 2, box!.y + box!.height / 2);
    await page.mouse.wheel(0, -120);
    await expect(readout(page)).not.toHaveText("100%");
    const zoomed = (await readout(page).textContent()) ?? "";
    expect(parseInt(zoomed, 10)).toBeGreaterThan(100);

    await page.reload();
    await page.waitForSelector(".diagram-viewer-canvas svg");
    await expect(readout(page)).toHaveText(zoomed);

    await viewport.focus();
    await page.keyboard.press("f");
    const fitted = (await readout(page).textContent()) ?? "";
    expect(parseInt(fitted, 10)).toBeLessThan(100);
    await page.reload();
    await page.waitForSelector(".diagram-viewer-canvas svg");
    await expect(readout(page)).toHaveText(fitted);
  });

  test("source pane folds from the toolbar and persists, and the divider resizes by keyboard and drag", async ({
    page,
  }) => {
    await open(page);
    const pane = page.locator(".cli-diagram-source-pane");
    const splitter = page.locator(".text-workbench-splitter");
    await expect(pane).toBeVisible();
    await expect(splitter).toHaveAttribute("role", "separator");
    await page.getByRole("button", { name: "Hide source" }).click();
    await expect(pane).toBeHidden();
    await expect(splitter).toBeHidden();
    await expect(
      page.getByRole("button", { name: "Show source" }),
    ).toHaveAttribute("aria-pressed", "false");

    await page.reload();
    await page.waitForSelector(".diagram-viewer-canvas svg");
    await expect(pane).toBeHidden();
    await page.getByRole("button", { name: "Show source" }).click();
    await expect(pane).toBeVisible();
    await expect(splitter).toBeVisible();

    const before = await pane.boundingBox();
    await splitter.focus();
    await page.keyboard.press("ArrowRight");
    const afterKey = await pane.boundingBox();
    expect(afterKey!.width).toBeGreaterThan(before!.width + 10);
    expect(Number(await splitter.getAttribute("aria-valuenow"))).toBe(
      Math.round(afterKey!.width),
    );

    const box = await splitter.boundingBox();
    await page.mouse.move(box!.x + box!.width / 2, box!.y + box!.height / 2);
    await page.mouse.down();
    await page.mouse.move(
      box!.x + box!.width / 2 + 40,
      box!.y + box!.height / 2,
      { steps: 3 },
    );
    await page.mouse.up();
    const afterDrag = await pane.boundingBox();
    expect(afterDrag!.width).toBeGreaterThan(afterKey!.width + 20);
  });

  test("Edit in IDE guards dirty inline edits with Cancel and Revert, then collapses the source pane", async ({
    page,
  }) => {
    await open(page);
    const textarea = page.locator(".cli-diagram-source");
    await textarea.fill("x -> y");
    await expect(page.locator(".text-workbench-status")).toHaveText(
      "Unsaved changes",
    );
    await page.getByRole("button", { name: "Edit in IDE" }).click();
    const guard = page.locator(".text-workbench-close-guard");
    await expect(guard).toBeVisible();
    await expect(guard).toContainText("opening in the IDE");
    await guard.getByRole("button", { name: "Cancel" }).click();
    await expect(guard).toBeHidden();
    expect(
      await page.evaluate(
        () =>
          (
            window as unknown as { __posted: Array<{ type?: string }> }
          ).__posted.filter((m) => m.type === "textDiagramOpenSource").length,
      ),
    ).toBe(0);

    await page.getByRole("button", { name: "Edit in IDE" }).click();
    await guard.getByRole("button", { name: "Revert" }).click();
    await expect(guard).toBeHidden();
    await expect(textarea).toHaveValue("a -> b");
    await expect(page.locator(".cli-diagram-source-pane")).toBeHidden();
    expect(
      await page.evaluate(
        () =>
          (
            window as unknown as { __posted: Array<{ type?: string }> }
          ).__posted.filter((m) => m.type === "textDiagramOpenSource").length,
      ),
    ).toBe(1);
  });

  test("Save in the Edit in IDE guard opens only after a successful save", async ({
    page,
  }) => {
    await open(page);
    const textarea = page.locator(".cli-diagram-source");
    await textarea.fill("x -> y");
    await page.getByRole("button", { name: "Edit in IDE" }).click();
    const guard = page.locator(".text-workbench-close-guard");
    await guard.getByRole("button", { name: "Save", exact: true }).click();
    await expect(guard).toBeHidden();
    await expect
      .poll(() =>
        page.evaluate(
          () =>
            (
              window as unknown as { __posted: Array<{ type?: string }> }
            ).__posted.filter((m) => m.type === "textDiagramOpenSource").length,
        ),
      )
      .toBe(0);
    await page.evaluate(() => {
      window.dispatchEvent(
        new MessageEvent("message", {
          data: { type: "textDiagramSaved", ok: true, savedText: "x -> y" },
        }),
      );
    });
    await expect(page.locator(".cli-diagram-source-pane")).toBeHidden();
    await expect
      .poll(() =>
        page.evaluate(
          () =>
            (
              window as unknown as { __posted: Array<{ type?: string }> }
            ).__posted.filter((m) => m.type === "textDiagramOpenSource").length,
        ),
      )
      .toBe(1);
  });

  test("Copy SVG copies the preview markup and blank source shows a neutral empty state", async ({
    page,
  }) => {
    await page.addInitScript(() => {
      Object.defineProperty(navigator, "clipboard", {
        configurable: true,
        value: {
          writeText: async (text: string) => {
            (window as unknown as { __copiedSvg?: string }).__copiedSvg = text;
          },
        },
      });
    });
    await open(page);
    await page.getByRole("button", { name: "Copy SVG" }).click();
    await expect(page.getByRole("button", { name: "Copied" })).toBeVisible();
    const copied = await page.evaluate(
      () => (window as unknown as { __copiedSvg?: string }).__copiedSvg,
    );
    expect(copied).toContain("<svg");

    const textarea = page.locator(".cli-diagram-source");
    await expect(textarea).toHaveAttribute(
      "placeholder",
      /Type diagram source/,
    );
    await textarea.fill("   ");
    await expect(
      page.locator(".cli-diagram-preview .ui-empty-state"),
    ).toBeVisible();
    await expect(page.locator(".ui-inline-error")).toHaveCount(0);
    await expect(textarea).toBeEditable();
  });
});
