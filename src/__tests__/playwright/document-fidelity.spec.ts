/**
 * Playwright: content the editor must never silently drop on open/save.
 *
 * Runs against syntax-roundtrip.html (the PRODUCTION extension list and
 * load/save pipeline — see harness/syntax-roundtrip-harness.ts), so a schema
 * gap shows up exactly as a user would hit it: the construct disappears from
 * the saved file.
 */

import { test, expect, Page } from "@playwright/test";

interface SyntaxRoundtripAPI {
  isReady(): boolean;
  setMarkdown(md: string): void;
  getMarkdown(): string;
}

type HarnessWindow = Window & { editorAPI?: SyntaxRoundtripAPI };

async function roundTrip(page: Page, md: string): Promise<string> {
  await page.evaluate((content: string) => {
    (window as HarnessWindow).editorAPI?.setMarkdown(content);
  }, md);
  return page.evaluate(
    () => (window as HarnessWindow).editorAPI?.getMarkdown() ?? "",
  );
}

test.beforeEach(async ({ page }) => {
  await page.goto("/syntax-roundtrip.html");
  await page.waitForFunction(
    () => (window as HarnessWindow).editorAPI?.isReady() === true,
    undefined,
    { timeout: 10_000 },
  );
});

test("@roundtrip a horizontal rule survives open/save", async ({ page }) => {
  const out = await roundTrip(page, "Above\n\n---\n\nBelow\n");
  expect(out).toMatch(/Above\n\n(---|\*\*\*|___)\n\nBelow/);
});

test("@roundtrip an asterisk horizontal rule survives open/save", async ({
  page,
}) => {
  const out = await roundTrip(page, "Above\n\n***\n\nBelow\n");
  expect(out).toMatch(/Above\n\n(---|\*\*\*|___)\n\nBelow/);
});

test("@roundtrip inline sup/sub HTML keeps its text", async ({ page }) => {
  const out = await roundTrip(page, "E = mc<sup>2</sup> and H<sub>2</sub>O\n");
  expect(out).toContain("<sup>2</sup>");
  expect(out).toContain("<sub>2</sub>");
});

test("@roundtrip an inline HTML comment survives open/save", async ({
  page,
}) => {
  const out = await roundTrip(page, "Before <!-- inline note --> after.\n");
  expect(out).toContain("Before <!-- inline note --> after.");
});

test("@roundtrip extra blank lines between paragraphs survive open/save", async ({
  page,
}) => {
  const out = await roundTrip(page, "Before the gap\n\n\n\nafter the gap\n");
  expect(out).toMatch(/Before the gap\n{3,}after the gap/);
});

test("@roundtrip an HTML table with attributes keeps them", async ({
  page,
}) => {
  const html =
    '<table class="sq-table"><tr><td colspan="2">wide</td></tr><tr><td>a</td><td>b</td></tr></table>';
  const out = await roundTrip(page, `${html}\n\nAfter\n`);
  expect(out).toContain('class="sq-table"');
  expect(out).toContain('colspan="2"');
});

test("@roundtrip a raw HTML block keeps its content", async ({ page }) => {
  const out = await roundTrip(page, "<div>raw block</div>\n\nAfter\n");
  expect(out).toContain("raw block");
  expect(out).toContain("</div>");
});
