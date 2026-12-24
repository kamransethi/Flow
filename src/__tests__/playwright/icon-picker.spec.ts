/**
 * Spec 121 SC-002 / SC-003 — the icon picker in a real browser, fully by
 * keyboard, against the real generated icon assets (harness/icons/, written
 * by build-playwright-harness.js).
 *
 * The harness bundles strip CSS imports, so the picker's own stylesheets are
 * injected per test; that keeps the grid a fixed-height scroll container and
 * exercises the virtualizer as in production.
 */

import path from "path";
import { test, expect, type Page } from "@playwright/test";

const ROOT = path.resolve(__dirname, "../../..");
const STYLES = [
  "src/webview/shared/tokens/primitives.css",
  "src/webview/shared/themes/flow-light.css",
  "src/webview/shared/tokens/scales.css",
  "src/webview/shared/tokens/semantic.css",
  "src/webview/shared/tokens/components.css",
  "src/webview/core/iconSets.css",
  "src/webview/utils/iconPicker.css",
];

/** (Re)mounts the anchor; the picker's in-memory state survives. */
async function mount(
  page: Page,
  sets: string[],
  current: string | null = null,
  context: string | null = null,
) {
  await page.evaluate(
    ([s, c, ctx]) =>
      (
        window as unknown as {
          iconPickerAPI: {
            mount(sets: unknown, current: unknown, context: unknown): void;
          };
        }
      ).iconPickerAPI.mount(s, c, ctx ?? undefined),
    [sets, current, context] as const,
  );
}

async function setup(
  page: Page,
  sets: string[],
  current: string | null = null,
  context: string | null = null,
) {
  await page.goto("/");
  await page.waitForFunction(() =>
    Boolean((window as unknown as { iconPickerAPI?: unknown }).iconPickerAPI),
  );
  for (const file of STYLES) {
    await page.addStyleTag({ path: path.join(ROOT, file) });
  }
  await mount(page, sets, current, context);
}

function events(page: Page): Promise<string[]> {
  return page.evaluate(
    () =>
      (window as unknown as { iconPickerAPI: { events: string[] } })
        .iconPickerAPI.events,
  );
}

test.describe("icon picker", () => {
  test("@smoke is fully operable by keyboard and returns focus (SC-002)", async ({
    page,
  }) => {
    await setup(page, ["codicon"]);
    const anchor = page.locator("#icon-picker-anchor");
    await anchor.focus();
    await page.keyboard.press("Enter");

    const dialog = page.getByRole("dialog", { name: "Choose an icon" });
    await expect(dialog).toBeVisible();
    await expect(
      page.getByRole("searchbox", { name: "Search icons" }),
    ).toBeFocused();

    await page.keyboard.type("rocket");
    await expect(dialog.getByRole("gridcell").first()).toHaveAttribute(
      "aria-label",
      "rocket, Codicons",
    );
    await page.keyboard.press("ArrowDown");
    await expect(page.getByRole("grid", { name: "Icons" })).toBeFocused();
    await expect(dialog.locator(".icon-picker-footer-id")).toHaveText("rocket");
    await page.keyboard.press("Enter");

    await expect(dialog).toHaveCount(0);
    await expect(anchor).toBeFocused();
    expect(await events(page)).toEqual(["select:rocket"]);
  });

  test("Escape closes and returns focus; Remove icon is offered", async ({
    page,
  }) => {
    await setup(page, ["codicon"], "check");
    const anchor = page.locator("#icon-picker-anchor");
    await anchor.click();
    const dialog = page.getByRole("dialog", { name: "Choose an icon" });
    await expect(dialog.locator(".icon-picker-cell-current")).toHaveAttribute(
      "aria-label",
      "check, Codicons",
    );
    await expect(
      dialog.getByRole("button", { name: "Remove icon" }),
    ).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
    await expect(anchor).toBeFocused();
  });

  test("searches metadata across sets and renders SVG glyphs (SC-003)", async ({
    page,
  }) => {
    await setup(page, ["codicon", "ph", "fa6-solid"]);
    await page.locator("#icon-picker-anchor").click();
    const dialog = page.getByRole("dialog", { name: "Choose an icon" });

    await page.keyboard.type("launch");
    await expect(
      dialog.getByRole("gridcell", { name: "rocket, Codicons", exact: true }),
    ).toBeVisible();

    await page.getByRole("searchbox", { name: "Search icons" }).fill("money");
    const phosphor = dialog.locator(
      '.icon-picker-cell[aria-label$=", Phosphor"]',
    );
    await expect(phosphor.first()).toBeVisible();
    await expect(phosphor.first().locator("svg")).toHaveCount(1);
  });

  test("virtualizes: only a window of rows exists for ~11k icons", async ({
    page,
  }) => {
    await setup(page, [
      "codicon",
      "ph",
      "fa6-solid",
      "fa6-regular",
      "fa6-brands",
    ]);
    await page.locator("#icon-picker-anchor").click();
    const cells = page.locator(".icon-picker-cell");
    await expect(cells.first()).toBeVisible();
    expect(await cells.count()).toBeLessThan(300);
    await page.locator(".icon-picker-grid").evaluate((g) => {
      g.scrollTop = 20000;
      g.dispatchEvent(new Event("scroll"));
    });
    await expect
      .poll(async () => cells.first().getAttribute("data-index"))
      .not.toBe("0");
  });

  test("tabs follow display order: All, Phosphor, Font Awesome, Codicons", async ({
    page,
  }) => {
    await setup(page, ["codicon", "fa6-solid", "ph"]);
    await page.locator("#icon-picker-anchor").click();
    const dialog = page.getByRole("dialog", { name: "Choose an icon" });
    await expect(dialog.getByRole("tab")).toHaveText([
      "All",
      "Phosphor",
      "Font Awesome",
      "Codicons",
    ]);
  });

  test("remembers the last tab + weight per caller; a current icon wins (FR-011)", async ({
    page,
  }) => {
    // No host in the harness: the webview state module applies the pick
    // locally, so the reopened picker reads the remembered view from it.
    const sets = ["codicon", "ph", "fa6-solid"];
    await setup(page, sets, null, "panels");
    const anchor = page.locator("#icon-picker-anchor");
    const dialog = page.getByRole("dialog", { name: "Choose an icon" });
    const tab = (name: string) => dialog.getByRole("tab", { name });
    const duotone = dialog.getByRole("button", { name: "Duotone" });

    await anchor.click();
    await expect(tab("All")).toHaveAttribute("aria-selected", "true");
    await tab("Phosphor").click();
    await duotone.click();
    await expect(duotone).toHaveAttribute("aria-pressed", "true");
    const first = dialog.getByRole("gridcell").first();
    await expect(first).toHaveAttribute("aria-label", /-duotone, Phosphor$/);
    await first.click();
    await expect(dialog).toHaveCount(0);
    const [picked] = await events(page);
    expect(picked).toMatch(/^select:ph:[a-z0-9-]+-duotone$/);

    // Same context, no current → Phosphor tab with Duotone selected.
    await anchor.click();
    await expect(tab("Phosphor")).toHaveAttribute("aria-selected", "true");
    await expect(duotone).toHaveAttribute("aria-pressed", "true");
    await expect(dialog.getByRole("gridcell").first()).toHaveAttribute(
      "aria-label",
      /-duotone, Phosphor$/,
    );
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);

    // Another context keeps its own (default) view.
    await mount(page, sets, null, "frontmatter");
    await anchor.click();
    await expect(tab("All")).toHaveAttribute("aria-selected", "true");
    await page.keyboard.press("Escape");

    // Same context with a codicon current → Codicons tab, icon highlighted.
    await mount(page, sets, "check", "panels");
    await anchor.click();
    await expect(tab("Codicons")).toHaveAttribute("aria-selected", "true");
    await expect(dialog.locator(".icon-picker-cell-current")).toHaveAttribute(
      "aria-label",
      "check, Codicons",
    );
  });
});
