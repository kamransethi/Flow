/**
 * Main toolbar layout at real widths (spec 124 SC-001 to SC-003, US1).
 *
 * Uses toolbar.html: the production toolbar over a TipTap editor with the
 * bundled webview CSS and fonts. The Jest suites cover the overflow policy
 * with fake widths; this checks what is visible with real measurements.
 */

import { test, expect, type Page } from "@playwright/test";
import type { ToolbarHarnessApi } from "./harness/toolbar-harness";

const PAGE = "/toolbar.html";

type HarnessWindow = { toolbarAPI: ToolbarHarnessApi };

/** Never hidden at any width (FR-003). */
const NEVER_HIDE = [
  "save",
  "paragraph",
  "format.bold",
  "format.italic",
  "link.edit",
  "list.bullet",
  "list.ordered",
  "view.toggleProperties",
  "more",
];

/** Every item but », in toolbar order. */
const ALL_ITEMS = [
  "save",
  "export.git",
  "export",
  "history.undo",
  "history.redo",
  "paragraph",
  "format.bold",
  "format.italic",
  "format.underline",
  "format.strike",
  "format.code",
  "format.highlight",
  "colour",
  "list.bullet",
  "list.ordered",
  "list.task",
  "blockquote.toggle",
  "codeBlock.plaintext",
  "link.edit",
  "image.hostPicker",
  "table",
  "insert",
  "find",
  "file.openAsText",
  "file.copyLink",
  "view.pageView",
  "view.present",
  "view.toggleProperties",
  "more",
];

async function open(page: Page, width: number, ai = false): Promise<void> {
  await page.setViewportSize({ width: width + 40, height: 700 });
  await page.goto(PAGE);
  await page.waitForFunction(
    () => (window as unknown as HarnessWindow).toolbarAPI?.isReady(),
    undefined,
    { timeout: 10_000 },
  );
  await page.evaluate(() => document.fonts.ready);
  await setWidth(page, width);
  if (ai) await setAi(page, true);
}

const visible = (page: Page) =>
  page.evaluate(() =>
    (window as unknown as HarnessWindow).toolbarAPI.visibleItems(),
  );

const iconOnly = (page: Page, id: string) =>
  page.evaluate(
    (i) => (window as unknown as HarnessWindow).toolbarAPI.iconOnly(i),
    id,
  );

const blockStarts = (page: Page) =>
  page.evaluate(() =>
    (window as unknown as HarnessWindow).toolbarAPI.blockStarts(),
  );

async function settle(page: Page): Promise<void> {
  // ResizeObserver → requestAnimationFrame → React commit.
  await page.evaluate(
    () =>
      new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
      ),
  );
}

async function setWidth(page: Page, width: number): Promise<void> {
  await page.evaluate(
    (w) => (window as unknown as HarnessWindow).toolbarAPI.setWidth(w),
    width,
  );
  await settle(page);
}

async function setAi(page: Page, text: boolean): Promise<void> {
  await page.evaluate(
    (t) => (window as unknown as HarnessWindow).toolbarAPI.setAi(t, t),
    text,
  );
  await settle(page);
}

const hiddenOf = (items: string[], all = ALL_ITEMS) =>
  all.filter((id) => !items.includes(id));

/** Measured row: what fits and what the never-hide set and cluster cost. */
async function report(page: Page): Promise<Record<string, number>> {
  return page.evaluate(() => {
    const row = document.querySelector<HTMLElement>(".toolbar-row")!;
    const widths: Record<string, number> = { row: row.clientWidth };
    row.querySelectorAll<HTMLElement>("[data-toolbar-item]").forEach((el) => {
      widths[el.dataset.toolbarItem ?? ""] =
        Math.round(el.getBoundingClientRect().width * 10) / 10;
    });
    return widths;
  });
}

test.describe("toolbar layout at real widths (SC-001, SC-002)", () => {
  test("shows everything with labels at 1600 px, AI off and on", async ({
    page,
  }) => {
    await open(page, 1600);
    expect(await visible(page)).toEqual(ALL_ITEMS);
    await setAi(page, true);
    const items = await visible(page);
    expect(items).toContain("askAi");
    expect(items).not.toContain("overflow");
    expect(await iconOnly(page, "askAi")).toBe(false);
    expect(await iconOnly(page, "insert")).toBe(false);
  });

  test("hides nothing and shows every label at 1440 px with AI on", async ({
    page,
  }) => {
    await open(page, 1440, true);
    const items = await visible(page);
    expect(hiddenOf(items, [...ALL_ITEMS, "askAi"])).toEqual([]);
    expect(items).not.toContain("overflow");
    expect(await iconOnly(page, "askAi")).toBe(false);
    expect(await iconOnly(page, "insert")).toBe(false);
  });

  test("hides nothing at 1280 px with AI off", async ({ page }) => {
    await open(page, 1280);
    expect(hiddenOf(await visible(page))).toEqual([]);
  });

  // With the Find button in the right-hand cluster the AI-off row needs about
  // 1,130 px with labels; at 1024 px Present, Export and the low-ranked
  // right-hand items hide while the never-hide set and Find stay.
  test("keeps never-hide and Find while Present, Export and low-rank items hide at 1024 px", async ({
    page,
  }) => {
    await open(page, 1024);
    const items = await visible(page);
    test.info().annotations.push({
      type: "widths",
      description: JSON.stringify(await report(page)),
    });
    expect(hiddenOf(items)).toEqual([
      "export",
      "history.redo",
      "file.openAsText",
      "file.copyLink",
      "view.pageView",
      "view.present",
    ]);
    expect(items).toContain("find");
  });

  test("hides code block plain text too at 1000 px with AI off", async ({
    page,
  }) => {
    await open(page, 1000);
    const items = await visible(page);
    expect(hiddenOf(items)).toEqual([
      "export",
      "history.redo",
      "codeBlock.plaintext",
      "file.openAsText",
      "file.copyLink",
      "view.pageView",
      "view.present",
    ]);
    expect(items).toContain("overflow");
    expect(items).toContain("find");
    expect(await iconOnly(page, "insert")).toBe(true);
  });

  test("keeps the never-hide set plus Git, Undo, code, Highlight, Colour and Insert at 800 px", async ({
    page,
  }) => {
    await open(page, 800);
    const items = await visible(page);
    test.info().annotations.push({
      type: "visible at 800",
      description: items.join(", "),
    });
    for (const id of [
      ...NEVER_HIDE,
      "overflow",
      "export.git",
      "history.undo",
      "format.code",
      "format.highlight",
      "colour",
      "insert",
    ]) {
      expect(items, id).toContain(id);
    }
  });

  test("keeps only the never-hide set and » at 640 px with AI on", async ({
    page,
  }) => {
    await open(page, 640, true);
    const items = await visible(page);
    test.info().annotations.push({
      type: "visible at 640",
      description: items.join(", "),
    });
    for (const id of [...NEVER_HIDE, "overflow"]) {
      expect(items, id).toContain(id);
    }
    expect(items).not.toContain("view.present");
    expect(items).not.toContain("askAi");
  });

  test("hides items in rank order as the row narrows", async ({ page }) => {
    await open(page, 1600);
    const RANK = [
      "view.present",
      "view.pageView",
      "export",
      "file.openAsText",
      "file.copyLink",
      "history.redo",
      "codeBlock.plaintext",
      "blockquote.toggle",
      "list.task",
      "table",
      "image.hostPicker",
      "format.strike",
      "format.underline",
      "format.code",
      "format.highlight",
      "colour",
      "history.undo",
      "export.git",
      "insert",
      "find",
    ];
    const order: string[] = [];
    for (let width = 1100; width >= 470; width -= 6) {
      await setWidth(page, width);
      // A step can hide two items at once (» costs what the first one frees).
      const fresh = hiddenOf(await visible(page))
        .filter((id) => !order.includes(id))
        .sort((a, b) => RANK.indexOf(a) - RANK.indexOf(b));
      order.push(...fresh);
    }
    expect(order).toEqual(RANK);
  });
});

test.describe("the » menu (FR-006)", () => {
  test("lists hidden items under their group with labels and shortcuts", async ({
    page,
  }) => {
    await open(page, 800);
    await page.locator('[data-toolbar-item="overflow"]').click();
    const menu = page.locator(".toolbar-overflow-menu");
    await expect(menu).toBeVisible();
    const labels = await menu.locator(".ui-menu-label").allTextContents();
    expect(labels[0]).toBe("Export");
    expect(labels).toContain("View");
    const texts = await menu.locator(".ui-menu-text").allTextContents();
    expect(texts.slice(0, 2)).toEqual(["Export to Word", "Export to PDF"]);
    expect(texts).toContain("Start presentation");
    const redo = menu.locator(".ui-menu-item", { hasText: "Redo" });
    await expect(redo.locator(".ui-menu-shortcut")).toHaveText(/Z/);
  });

  test("opens the block menu anchored to »", async ({ page }) => {
    await open(page, 480);
    const trigger = page.locator('[data-toolbar-item="overflow"]');
    await trigger.click();
    await page
      .locator(".toolbar-overflow-menu .ui-menu-item", {
        hasText: "Insert block…",
      })
      .click();
    const menu = page.locator(".ui-block-menu");
    await expect(menu).toBeVisible();
    const t = (await trigger.boundingBox())!;
    const m = (await menu.boundingBox())!;
    // Right below », spanning it (shifted left to stay in the viewport),
    // not placed against the whole row.
    expect(Math.abs(m.y - (t.y + t.height))).toBeLessThan(16);
    expect(m.x).toBeLessThanOrEqual(t.x);
    expect(m.x + m.width).toBeGreaterThanOrEqual(t.x + t.width);
    await page.keyboard.press("Escape");
    await expect(menu).toBeHidden();
  });
});

test.describe("stability (SC-003, US1.4, US1.5)", () => {
  const MIXED = [
    "<h1>Title</h1>",
    "<p>Paragraph one</p>",
    "<h2>Section</h2>",
    "<ul><li><p>Bullet</p></li></ul>",
    "<ol><li><p>Number</p></li></ol>",
    "<blockquote><p>Quote</p></blockquote>",
    "<pre><code>code()</code></pre>",
    "<h3>Sub</h3>",
    '<ul data-type="taskList"><li data-type="taskItem" data-checked="false"><p>Task</p></li></ul>',
    "<p>Paragraph two</p>",
    "<table><tr><th><p>A</p></th><th><p>B</p></th></tr><tr><td><p>1</p></td><td><p>2</p></td></tr></table>",
    "<h4>Deep</h4>",
    "<p>Paragraph three</p>",
    "<h5>Deeper</h5>",
    "<blockquote><p>Another quote</p></blockquote>",
    "<pre><code>more()</code></pre>",
    "<p>A much longer paragraph that wraps across the line</p>",
    "<ul><li><p>Last bullet</p></li></ul>",
    "<h2>End</h2>",
    "<p>Done</p>",
  ];

  test("moving the cursor through 20 mixed blocks changes no item at a threshold width", async ({
    page,
  }) => {
    await open(page, 1600);
    await page.evaluate(
      (html) => (window as unknown as HarnessWindow).toolbarAPI.setHtml(html),
      MIXED.join(""),
    );
    // Find the width where Export just hides, then sit 1 px inside it.
    let threshold = 0;
    for (let width = 1200; width >= 900; width -= 1) {
      await setWidth(page, width);
      if (!(await visible(page)).includes("export")) {
        threshold = width;
        break;
      }
    }
    expect(threshold).toBeGreaterThan(0);
    test.info().annotations.push({
      type: "threshold",
      description: `Export hides at ${threshold} px`,
    });

    const starts = await blockStarts(page);
    expect(starts).toHaveLength(20);
    // Outside the table first, so the table's never-hide boost is not counted.
    await page.evaluate(
      (p) => (window as unknown as HarnessWindow).toolbarAPI.setCursor(p),
      starts[1],
    );
    await settle(page);
    const baseline = await visible(page);
    for (const [index, pos] of starts.entries()) {
      await page.evaluate(
        (p) => (window as unknown as HarnessWindow).toolbarAPI.setCursor(p),
        pos,
      );
      await settle(page);
      const items = await visible(page);
      if (index === 10) {
        // In the table Table ▾ joins the never-hide set; nothing else moves.
        expect(items.filter((id) => id !== "table")).toEqual(
          baseline.filter((id) => id !== "table"),
        );
      } else {
        expect(items, `block ${index}`).toEqual(baseline);
      }
    }
  });

  test("the dirty state does not move anything", async ({ page }) => {
    await open(page, 1000);
    const before = await visible(page);
    const box = await page.locator('[data-toolbar-item="save"]').boundingBox();
    await page.evaluate(() =>
      (window as unknown as HarnessWindow).toolbarAPI.setDirty(true),
    );
    await settle(page);
    expect(await visible(page)).toEqual(before);
    expect(
      await page.locator('[data-toolbar-item="save"]').boundingBox(),
    ).toEqual(box);
    await expect(page.locator('[data-toolbar-item="save"]')).toBeEnabled();
  });

  test("keeps Table ▾ visible in a table at 640 px", async ({ page }) => {
    await open(page, 640);
    await page.evaluate(
      (html) => (window as unknown as HarnessWindow).toolbarAPI.setHtml(html),
      "<p>Before</p><table><tr><th><p>A</p></th></tr><tr><td><p>1</p></td></tr></table>",
    );
    await page.evaluate(() =>
      (window as unknown as HarnessWindow).toolbarAPI.setCursor(2),
    );
    await settle(page);
    expect(await visible(page)).not.toContain("table");
    const starts = await blockStarts(page);
    await page.evaluate(
      (p) => (window as unknown as HarnessWindow).toolbarAPI.setCursor(p),
      starts[1],
    );
    await settle(page);
    expect(await visible(page)).toContain("table");
    await page.locator('[data-toolbar-item="table"]').click();
    await expect(
      page.locator("[role='menu'] .ui-menu-label", { hasText: "Row" }),
    ).toBeVisible();
  });
});
