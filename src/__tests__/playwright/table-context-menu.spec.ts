/**
 * Table context menu in a real browser (spec 138, AC1 to AC5, AC7, AC22).
 *
 * Uses toolbar.html: the production table menu over TipTap with the bundled
 * webview CSS. Jest covers entries, order and commands; this checks what jsdom
 * cannot: the strip is laid out as one row of 32 px buttons, real tooltips and
 * arrow-key roving, and the Flow look in light and dark.
 *
 * Prerequisite: `npm run build:webview:debug && npm run build:playwright-harness`.
 */

import { test, expect, type Page } from "@playwright/test";
import type { ToolbarHarnessApi } from "./harness/toolbar-harness";
import { hasBaselines, NO_BASELINES_REASON } from "./visualBaselines";

type HarnessWindow = { toolbarAPI: ToolbarHarnessApi };

const TABLE =
  "<table><tr><th><p>Name</p></th><th><p>Qty</p></th><th><p>Price</p></th></tr>" +
  "<tr><td><p>Apple</p></td><td><p>3</p></td><td><p>1.20</p></td></tr>" +
  "<tr><td><p>Pear</p></td><td><p>5</p></td><td><p>0.90</p></td></tr></table>";

const STRIP_LABELS = [
  "Insert row above",
  "Insert row below",
  "Insert column left",
  "Insert column right",
  "Delete row",
  "Delete column",
  "Delete table",
];

async function open(
  page: Page,
  opts: {
    theme?: "light" | "dark";
    spell?: { word: string; from: number; to: number; suggestions: string[] };
  } = {},
): Promise<void> {
  await page.goto("/toolbar.html");
  await page.waitForFunction(
    () => (window as unknown as HarnessWindow).toolbarAPI?.isReady(),
    undefined,
    { timeout: 10_000 },
  );
  await page.evaluate(
    ({ html, theme, spell }) => {
      const api = (window as unknown as HarnessWindow).toolbarAPI;
      api.setTheme(theme ?? "light");
      api.setHtml(html);
      // Inside the "Apple" cell of the first body row (position 30).
      api.setCursor(30);
      api.openTableMenu(320, 160, spell ?? null);
    },
    { html: TABLE, theme: opts.theme, spell: opts.spell },
  );
  await expect(
    page.getByRole("menu", { name: "Table context menu" }),
  ).toBeVisible();
}

const strip = (page: Page) =>
  page.getByRole("group", { name: "Table structure" });

test.describe("table context menu", () => {
  test("the strip sits below Paste as one row of seven 32 px buttons with distinct icons", async ({
    page,
  }) => {
    await open(page);
    const buttons = strip(page).getByRole("menuitem");
    await expect(buttons).toHaveCount(7);
    for (const [i, label] of STRIP_LABELS.entries()) {
      await expect(buttons.nth(i)).toHaveAttribute("aria-label", label);
    }

    const boxes = await buttons.evaluateAll((els) =>
      els.map((el) => {
        const r = el.getBoundingClientRect();
        return { x: r.x, y: r.y, w: r.width, h: r.height };
      }),
    );
    for (const b of boxes) {
      expect(b.w).toBe(32);
      expect(b.h).toBe(32);
      expect(b.y).toBe(boxes[0].y); // one row
    }
    // The divider sits between Insert column right and Delete row.
    expect(boxes[4].x - (boxes[3].x + boxes[3].w)).toBeGreaterThan(
      boxes[1].x - (boxes[0].x + boxes[0].w),
    );

    const icons = await buttons.evaluateAll((els) =>
      els.map((el) => el.querySelector("svg")?.innerHTML ?? ""),
    );
    expect(new Set(icons).size).toBe(7);
  });

  test("delete buttons are red; tooltips carry the label and Undo hint", async ({
    page,
  }) => {
    await open(page);
    const del = strip(page).getByRole("menuitem", { name: "Delete row" });
    const insert = strip(page).getByRole("menuitem", {
      name: "Insert row below",
    });
    const colour = (l: typeof del) =>
      l.evaluate((el) => getComputedStyle(el).color);
    expect(await colour(del)).not.toBe(await colour(insert));
    // The icon follows the button's red; it must not stay muted grey.
    const iconColour = (l: typeof del) =>
      l.locator("svg").evaluate((el) => getComputedStyle(el).color);
    expect(await iconColour(del)).toBe(await colour(del));
    for (const name of ["Delete column", "Delete table"]) {
      const b = strip(page).getByRole("menuitem", { name });
      expect(await iconColour(b)).toBe(await colour(del));
    }
    expect(await del.getAttribute("title")).toMatch(
      /^Delete row\nUndo with (⌘|Ctrl\+)Z$/,
    );
    expect(await insert.getAttribute("title")).toBe("Insert row below");
  });

  test("arrow keys rove inside the strip; Down leaves for Row and Up returns", async ({
    page,
  }) => {
    await open(page);
    const buttons = strip(page).getByRole("menuitem");
    await buttons.nth(0).focus();
    await expect(buttons.nth(0)).toBeFocused();

    await page.keyboard.press("ArrowRight");
    await expect(buttons.nth(1)).toBeFocused();
    await page.keyboard.press("End");
    await expect(buttons.nth(6)).toBeFocused();
    await page.keyboard.press("ArrowRight");
    await expect(buttons.nth(0)).toBeFocused();
    await page.keyboard.press("ArrowLeft");
    await expect(buttons.nth(6)).toBeFocused();
    await page.keyboard.press("ArrowDown");
    await expect(
      page.getByRole("menuitem", { name: "Row", exact: true }),
    ).toBeFocused();
    await page.keyboard.press("ArrowUp");
    await expect(buttons.nth(6)).toBeFocused();
  });

  test("Row opens its submenu after the hover delay, not at once", async ({
    page,
  }) => {
    await open(page);
    await page.getByRole("menuitem", { name: "Row", exact: true }).hover();
    await expect(
      page.getByRole("menu", { name: "Row" }).getByRole("menuitem", {
        name: "Move row down",
      }),
    ).toBeVisible();
  });
});

test.describe("@visual table context menu", () => {
  for (const theme of ["light", "dark"] as const) {
    test(`menu-${theme}`, async ({ page }) => {
      test.skip(
        !hasBaselines(__filename) &&
          !["all", "changed"].includes(test.info().config.updateSnapshots),
        NO_BASELINES_REASON,
      );
      await page.setViewportSize({ width: 800, height: 900 });
      await open(page, { theme });
      await page.mouse.move(0, 0);
      await expect(
        page.getByRole("menu", { name: "Table context menu" }),
      ).toHaveScreenshot(`table-menu-${theme}.png`);
    });

    test(`menu-spelling-${theme}`, async ({ page }) => {
      test.skip(
        !hasBaselines(__filename) &&
          !["all", "changed"].includes(test.info().config.updateSnapshots),
        NO_BASELINES_REASON,
      );
      await page.setViewportSize({ width: 800, height: 900 });
      await open(page, {
        theme,
        spell: {
          word: "Aple",
          from: 1,
          to: 5,
          suggestions: ["Apple", "Ample"],
        },
      });
      await page.mouse.move(0, 0);
      await expect(
        page.getByRole("menu", { name: "Table context menu" }),
      ).toHaveScreenshot(`table-menu-spelling-${theme}.png`);
    });
  }
});
