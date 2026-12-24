/**
 * Editor page meta row: the category/tag chip and updated/words/read-time
 * line sit inside the paper card, matching the Flow mockup.
 */
import { test, expect } from "@playwright/test";
import * as path from "path";

test.describe("Editor in-page meta @smoke", () => {
  test("renders the category chip and dot-separated stats inside the paper", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1040, height: 620 });
    await page.goto("/editor-meta.html");
    await expect(page.locator(".editor-paper")).toBeVisible();

    const paper = page.locator(".editor-paper");
    await expect(paper.locator(".editor-meta-bar .meta-chip")).toContainText(
      "Product · Q4 release",
    );
    await expect(paper.locator(".meta-chip .meta-chip-lead svg")).toHaveCount(
      1,
    );
    await expect(paper.locator(".editor-meta-stats .meta-part")).toHaveText([
      "Updated 18 Dec 2026",
      "279 words",
      "2 min read",
    ]);
    await expect(paper.locator(".editor-meta-stats .meta-sep")).toHaveCount(2);
    await expect(
      paper.locator(".editor-meta-bar .frontmatter-view-btn"),
    ).toHaveText("Properties");
    // The meta row is inside the paper, above the editable body, not a bar outside it.
    expect(
      await paper.evaluate((el) =>
        Array.from(el.children).map((c) => c.className),
      ),
    ).toEqual(["editor-meta-bar", "markdown-editor"]);
    expect(
      await page.evaluate(() => {
        const stats = document.querySelector(".editor-meta-stats");
        const chip = document.querySelector(".editor-meta-stats .meta-chip");
        return {
          statsBg: getComputedStyle(stats as HTMLElement).backgroundColor,
          chipRadius: getComputedStyle(chip as HTMLElement).borderRadius,
        };
      }),
    ).toEqual({ statsBg: "rgba(0, 0, 0, 0)", chipRadius: "9999px" });
  });

  test("category chip opens a styled category dropdown and toggles closed", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1040, height: 620 });
    await page.goto("/editor-meta.html");
    const chip = page.locator(".meta-fm-cat-btn");
    await chip.click();
    const dropdown = page.locator(".cat-dropdown");
    await expect(dropdown).toBeVisible();
    // Bug: the category dropdown lost its styles and spilled inline text.
    expect(await dropdown.evaluate((el) => getComputedStyle(el).display)).toBe(
      "grid",
    );
    expect(
      await dropdown
        .locator(".cat-option")
        .first()
        .evaluate((el) => getComputedStyle(el).display),
    ).toBe("flex");
    await chip.click();
    await expect(dropdown).toHaveCount(0);
  });

  test("captures the acceptance screenshot when requested", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1040, height: 620 });
    await page.goto("/editor-meta.html");
    await expect(page.locator(".editor-paper")).toBeVisible();
    if (process.env.FLOW_ACCEPTANCE_CAPTURE === "1") {
      await page.locator(".editor-paper").screenshot({
        path: path.resolve(
          "specs/181-visual-uplift/acceptance/visual-uplift/markdown-editor.png",
        ),
      });
    }
  });
});
