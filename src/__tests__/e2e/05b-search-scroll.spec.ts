import { test, expect } from "@playwright/test";
import { launchVSCode, getEditorPage, MOD, isRecord } from "./helpers/launch";

test.describe("Search scrolls to the active match", () => {
  test("pressing Enter scrolls an off-screen match into view", async () => {
    const session = await launchVSCode("long-doc.md");
    try {
      const frame = await getEditorPage(session.window);
      if (!frame) throw new Error("editor frame not found");
      await frame.locator(".ProseMirror").click();

      await session.window.keyboard.press(`${MOD}+f`);
      const searchInput = frame.locator(
        '.ui-find-bar input[data-role="search"]',
      );
      await expect(searchInput).toBeVisible({ timeout: 5000 });
      await searchInput.fill("UNIQUENEEDLE");
      await expect(frame.locator(".ui-find-bar-counter")).toHaveText("1 of 2");

      // Move to the second (off-screen, further down the document) match.
      await searchInput.press("Enter");
      await expect(frame.locator(".ui-find-bar-counter")).toHaveText("2 of 2");

      const visible = await frame.evaluate(() => {
        const match = document.querySelector(
          ".find-and-replace-result-current",
        );
        if (!match) return false;
        const rect = match.getBoundingClientRect();
        return rect.top >= 0 && rect.bottom <= window.innerHeight;
      });
      expect(visible).toBe(true);

      if (isRecord()) {
        await session.screenshot("search-scroll-to-match");
      }
    } finally {
      await session.teardown();
    }
  });
});
