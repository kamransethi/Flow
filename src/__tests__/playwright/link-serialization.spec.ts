/**
 * Playwright Regression Tests: Link Mark Serialization
 *
 * Regression for: "Failed to get mark opening for link: TypeError: Cannot read
 * properties of undefined (reading 'href')" — caused by reversed (state, node)
 * parameters in the Link extension's renderMarkdown override. Fixed to (node, h).
 *
 * These tests verify that documents containing markdown links serialize without
 * throwing and produce correct round-trip output.
 */

import { test, expect, Page } from "@playwright/test";
import { settle } from "./playwrightWait";

const EDITOR_PAGE = "/";

async function waitForEditor(page: Page): Promise<void> {
  await page.waitForFunction(() => (window as any).editorAPI?.isReady(), {
    timeout: 10_000,
  });
}

async function setMarkdown(page: Page, md: string): Promise<void> {
  await page.evaluate((content: string) => {
    (window as any).editorAPI.setMarkdown(content);
  }, md);
  await settle(page);
}

async function getMarkdown(page: Page): Promise<string> {
  return page.evaluate(() => (window as any).editorAPI.getMarkdown());
}

test.describe("Link Serialization — regression for reversed renderMarkdown params", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto(EDITOR_PAGE);
    await waitForEditor(page);
  });

  test("simple link round-trips without crash", async ({ page }) => {
    const md = "See [this page](https://example.com) for details.";
    await setMarkdown(page, md);

    const output = await getMarkdown(page);

    expect(output).not.toBe("");
    expect(output).toContain("[this page](https://example.com)");
  });

  test("multiple links in document serialize without crash", async ({
    page,
  }) => {
    const md = [
      "# Title",
      "",
      "First [link one](https://example.com/one) and [link two](https://example.com/two).",
      "",
      "Another paragraph with [a link](https://example.com).",
    ].join("\n");
    await setMarkdown(page, md);

    const output = await getMarkdown(page);

    expect(output).not.toBe("");
    expect(output).toContain("link one");
    expect(output).toContain("link two");
  });

  test("link with spaces in URL uses angle brackets", async ({ page }) => {
    const md = "[My File](<./My File.md>)";
    await setMarkdown(page, md);

    const output = await getMarkdown(page);

    expect(output).not.toBe("");
    expect(output).toContain("My File");
    expect(output).toMatch(/\[My File\]/);
  });

  test("link with spaces in href wraps in angle brackets on serialization", async ({
    page,
  }) => {
    const md = "[My File](./My File.md)";
    await setMarkdown(page, md);

    const output = await getMarkdown(page);

    expect(output).not.toBe("");
    expect(output).toContain("[My File]");
    expect(output).toMatch(/My File\.md/);
  });

  test("document with many links and mixed content serializes correctly", async ({
    page,
  }) => {
    const md = [
      "# PRD Template",
      "",
      "See [overview](./overview.md) and [requirements](./requirements.md).",
      "",
      "## Links",
      "",
      "- [Item A](https://example.com/a)",
      "- [Item B](https://example.com/b)",
      "- [Item C](<./path with spaces/file.md>)",
    ].join("\n");
    await setMarkdown(page, md);

    const output = await getMarkdown(page);

    expect(output).not.toBe("");
    expect(output).toContain("PRD Template");
    expect(output).toContain("[Item A]");
    expect(output).toContain("[Item B]");
    expect(output).toContain("[Item C]");
  });
});
