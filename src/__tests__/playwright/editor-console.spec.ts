/**
 * Playwright Console-Cleanliness Tests
 *
 * Verifies that the editor produces zero console errors and zero unexpected
 * warnings on load, content change, and serialization (getMarkdown).
 *
 * Regressions guarded:
 *   - [tiptap warn] Duplicate extension names (globalDragHandle, gapCursor)
 *   - Any serialize() failure that logs to console
 *   - Any uncaught JS error on startup
 */

import { test, expect, Page, ConsoleMessage } from "@playwright/test";
import { settle } from "./playwrightWait";

const EDITOR_PAGE = "/";

interface ConsoleCapture {
  errors: string[];
  warnings: string[];
}

function captureConsole(page: Page): ConsoleCapture {
  const capture: ConsoleCapture = { errors: [], warnings: [] };
  page.on("console", (msg: ConsoleMessage) => {
    if (msg.type() === "error") {
      capture.errors.push(msg.text());
    }
    if (msg.type() === "warning") {
      capture.warnings.push(msg.text());
    }
  });
  return capture;
}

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

test.describe("Editor Console Cleanliness", () => {
  test("no console errors on load", async ({ page }) => {
    const capture = captureConsole(page);

    await page.goto(EDITOR_PAGE);
    await waitForEditor(page);

    expect(
      capture.errors,
      `Unexpected console errors on load: ${capture.errors.join("; ")}`,
    ).toHaveLength(0);
  });

  test("no duplicate TipTap extension name warnings on load", async ({
    page,
  }) => {
    const capture = captureConsole(page);

    await page.goto(EDITOR_PAGE);
    await waitForEditor(page);

    const duplicateWarnings = capture.warnings.filter((w) =>
      w.includes("Duplicate extension names"),
    );
    expect(
      duplicateWarnings,
      `Duplicate extension warning found: ${duplicateWarnings.join("; ")}`,
    ).toHaveLength(0);
  });

  test("no console errors after loading plain-text content", async ({
    page,
  }) => {
    await page.goto(EDITOR_PAGE);
    await waitForEditor(page);

    const capture = captureConsole(page);
    await setMarkdown(
      page,
      "# Hello\n\nThis is a paragraph.\n\nAnother paragraph.",
    );

    expect(
      capture.errors,
      `Errors after plain-text load: ${capture.errors.join("; ")}`,
    ).toHaveLength(0);
  });

  test("no console errors after loading content with links", async ({
    page,
  }) => {
    await page.goto(EDITOR_PAGE);
    await waitForEditor(page);

    const capture = captureConsole(page);
    const md = [
      "# Document With Links",
      "",
      "See [example](https://example.com) and [another](<./path with spaces.md>).",
      "",
      "- [Item A](https://a.com)",
      "- [Item B](https://b.com)",
    ].join("\n");
    await setMarkdown(page, md);

    expect(
      capture.errors,
      `Errors after link content load: ${capture.errors.join("; ")}`,
    ).toHaveLength(0);
  });

  test("no console errors during serialization of mixed content", async ({
    page,
  }) => {
    await page.goto(EDITOR_PAGE);
    await waitForEditor(page);

    const md = [
      "# Title",
      "",
      "Paragraph with [a link](https://example.com).",
      "",
      "| Col A | Col B |",
      "|-------|-------|",
      "| cell1 | cell2 |",
      "",
      "- bullet one",
      "- bullet two",
    ].join("\n");
    await setMarkdown(page, md);

    const capture = captureConsole(page);
    const result = await getMarkdown(page);

    expect(
      capture.errors,
      `Errors during serialization: ${capture.errors.join("; ")}`,
    ).toHaveLength(0);
    expect(result).not.toBe("");
    expect(result).toContain("Title");
  });

  test("serialization does not produce empty output for non-empty document with links", async ({
    page,
  }) => {
    await page.goto(EDITOR_PAGE);
    await waitForEditor(page);

    const md = "Hello [world](https://example.com), this is a test.";
    await setMarkdown(page, md);

    const capture = captureConsole(page);
    const result = await getMarkdown(page);

    expect(result).not.toBe("");
    expect(result).toContain("world");
    expect(
      capture.errors.filter((e) => e.includes("serialization")),
      "Serialization errors found",
    ).toHaveLength(0);
  });
});
