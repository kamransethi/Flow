import { test, expect, type Page } from "@playwright/test";
import { hasBaselines, NO_BASELINES_REASON } from "./visualBaselines";

/**
 * @visual — Component gallery: every shared UI component in Flow light and
 * dark on one page (harness/gallery.html, built from gallery-harness.tsx).
 * Run/update via `npm run test:visual[:update]`.
 */

const SECTIONS = [
  "Buttons",
  "Icons",
  "Badge and Chip",
  "Spinner",
  "Field",
  "Inline feedback",
  "EmptyState and PanelStatus",
  "SideNav and SearchField",
  "Menu",
  "Popover, HoverCard and Tooltip",
  "FloatingBar",
  "SidePanel",
  "PanelShell",
  "SettingRow",
  "ToneStatus",
  "UnsavedBar",
  "Dialog (React)",
  "DOM builders",
  "Checkbox / Radio / Switch",
  "Slider",
  "Segmented control and Tabs",
  "Combobox",
  "Number field",
  "Inline status tones",
  "Chip variants",
  "DialogSystem",
];

test.use({
  viewport: { width: 1050, height: 900 },
  reducedMotion: "reduce",
});

async function openGallery(
  page: Page,
  theme: "light" | "dark",
): Promise<string[]> {
  const errors: string[] = [];
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(msg.text());
  });
  page.on("pageerror", (err) => errors.push(err.message));
  // Clean URL: `serve` redirects /gallery.html to /gallery and drops the query.
  await page.goto(`/gallery?theme=${theme}`);
  await page.waitForSelector("body[data-gallery-ready='true']");
  return errors;
}

test.describe("@visual component gallery", () => {
  test("gallery renders every section without console errors", async ({
    page,
  }) => {
    const errors = await openGallery(page, "light");
    const titles = await page
      .locator("[data-gallery-section]")
      .evaluateAll((els) =>
        els.map((el) => el.getAttribute("data-gallery-section")),
      );
    expect(titles).toEqual(SECTIONS);
    // Modal dialogs were re-seated in flow, not left in the top layer.
    await expect(page.locator("dialog.ui-dialog[open]")).toHaveCount(9);
    await expect(page.locator("dialog.ui-dialog:modal")).toHaveCount(0);
    expect(errors).toEqual([]);
  });

  for (const theme of ["light", "dark"] as const) {
    test(`gallery-${theme}`, async ({ page }) => {
      test.skip(
        !hasBaselines(__filename) &&
          !["all", "changed"].includes(test.info().config.updateSnapshots),
        NO_BASELINES_REASON,
      );
      await openGallery(page, theme);
      await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
      await expect(page).toHaveScreenshot(`gallery-${theme}.png`, {
        fullPage: true,
        animations: "disabled",
      });
    });
  }
});
