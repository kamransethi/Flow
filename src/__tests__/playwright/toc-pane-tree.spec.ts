import { test, expect } from "@playwright/test";

test.describe("@smoke Inspector — outline tree", () => {
  test("renders the outline as a nested tree with the active heading marked", async ({
    page,
  }) => {
    await page.goto("/toc-pane.html");
    await page.waitForFunction(() => (window as any).tocPaneAPI !== undefined);

    await page.evaluate(() =>
      (window as any).tocPaneAPI.setAnchors([
        {
          id: "a",
          textContent: "One",
          level: 1,
          itemIndex: 0,
          pos: 1,
          isActive: false,
        },
        {
          id: "b",
          textContent: "Two",
          level: 2,
          itemIndex: 1,
          pos: 10,
          isActive: true,
        },
        {
          id: "c",
          textContent: "Three",
          level: 3,
          itemIndex: 2,
          pos: 20,
          isActive: false,
        },
      ]),
    );

    await expect(page.locator(".inspector .inspector-outline")).toBeVisible();
    await expect(page.locator(".inspector-outline-item")).toHaveCount(3);
    await expect(
      page.locator(
        ".inspector-outline-children .inspector-outline-children .inspector-outline-item",
      ),
    ).toHaveText("Three");
    await expect(
      page.locator(".inspector-outline-item.is-active"),
    ).toHaveAttribute("aria-current", "location");
  });

  test("the harness API can recreate the Inspector", async ({ page }) => {
    await page.goto("/toc-pane.html");
    await page.waitForFunction(() => (window as any).tocPaneAPI !== undefined);

    const paneCreated = await page.evaluate(() => {
      try {
        (window as any).tocPaneAPI.createPane();
        return true;
      } catch {
        return false;
      }
    });
    expect(paneCreated).toBe(true);
    await expect(page.locator(".inspector.is-open")).toHaveCount(1);
  });
});
