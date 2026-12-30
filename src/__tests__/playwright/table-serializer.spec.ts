/**
 * table-serializer.spec.ts
 *
 * Regression suite for tableMarkdownSerializer.ts — proves that ALL inline
 * marks (link, bold, italic, code, strike, combined) survive the round-trip:
 *   setMarkdown(input) → getMarkdown() → must equal input
 *
 * The root bug: applyMarks() had no 'link' case, so every markdown link
 * inside a table cell was serialized as plain text, destroying it on save.
 */

import { test, expect, type Page } from "@playwright/test";
import * as path from "path";
import { settle } from "./playwrightWait";

const HARNESS = `file://${path.resolve(__dirname, "harness/serialization.html")}`;

async function loadHarness(page: Page) {
  await page.goto(HARNESS);
  await page.waitForFunction(() => (window as any).editorAPI?.isReady());
}

async function roundTrip(page: Page, md: string): Promise<string> {
  await page.evaluate((m) => (window as any).editorAPI.setMarkdown(m), md);
  await settle(page);
  return page.evaluate(() => (window as any).editorAPI.getMarkdown());
}

// ── Link serialization ──────────────────────────────────────────────────────

test.describe("table cell serializer — link marks (regression)", () => {
  test("plain link in table cell survives round-trip", async ({ page }) => {
    await loadHarness(page);
    const input = [
      "| A | B |",
      "| --- | --- |",
      "| [Click here](https://example.com) | cell |",
    ].join("\n");
    const result = await roundTrip(page, input);
    expect(result).toContain("[Click here](https://example.com)");
    expect(result).not.toMatch(/(?<!\[)Click here(?!\])/);
  });

  test("issue-style link in table cell survives round-trip", async ({
    page,
  }) => {
    await loadHarness(page);
    const input = [
      "| Level | Rationale |",
      "| --- | --- |",
      "| Foundational | [DEMO-127 \u2014 Introduce all roles to GitHub](https://tracker.example.com/browse/DEMO-127) |",
    ].join("\n");
    const result = await roundTrip(page, input);
    expect(result).toContain(
      "[DEMO-127 \u2014 Introduce all roles to GitHub](https://tracker.example.com/browse/DEMO-127)",
    );
  });

  test("multiple links in same cell all survive", async ({ page }) => {
    await loadHarness(page);
    const input = [
      "| Col |",
      "| --- |",
      "| [Link A](https://a.com) and [Link B](https://b.com) |",
    ].join("\n");
    const result = await roundTrip(page, input);
    expect(result).toContain("[Link A](https://a.com)");
    expect(result).toContain("[Link B](https://b.com)");
  });

  test("link in header cell survives round-trip", async ({ page }) => {
    await loadHarness(page);
    const input = [
      "| [Header Link](https://header.com) | B |",
      "| --- | --- |",
      "| cell | cell |",
    ].join("\n");
    const result = await roundTrip(page, input);
    expect(result).toContain("[Header Link](https://header.com)");
  });
});

// ── Other inline marks ──────────────────────────────────────────────────────

test.describe("table cell serializer — other inline marks", () => {
  test("bold survives round-trip", async ({ page }) => {
    await loadHarness(page);
    const input = "| **bold text** |\n| --- |\n| cell |";
    const result = await roundTrip(page, input);
    expect(result).toContain("**bold text**");
  });

  test("italic survives round-trip", async ({ page }) => {
    await loadHarness(page);
    const input = "| _italic text_ |\n| --- |\n| cell |";
    const result = await roundTrip(page, input);
    // TipTap normalizes _text_ to *text* — both are valid GFM italic
    expect(result).toMatch(/[*_]italic text[*_]/);
  });

  test("inline code survives round-trip", async ({ page }) => {
    await loadHarness(page);
    const input = "| `code` |\n| --- |\n| cell |";
    const result = await roundTrip(page, input);
    expect(result).toContain("`code`");
  });

  test("strikethrough survives round-trip", async ({ page }) => {
    await loadHarness(page);
    const input = "| ~~struck~~ |\n| --- |\n| cell |";
    const result = await roundTrip(page, input);
    expect(result).toContain("~~struck~~");
  });
});

// ── Combined marks ──────────────────────────────────────────────────────────

test.describe("table cell serializer — combined marks", () => {
  test("bold link: link wraps bold text", async ({ page }) => {
    await loadHarness(page);
    // TipTap stores bold+link as text node with two marks.
    // Expected output: **[Bold Link](url)** — link outermost per GFM convention.
    const input = [
      "| Col |",
      "| --- |",
      "| **[Bold Link](https://example.com)** |",
    ].join("\n");
    const result = await roundTrip(page, input);
    // TipTap serializes bold+link as [**Bold Link**](url) — bold inside the link.
    // Both [**text**](url) and **[text](url)** are valid GFM.
    expect(result).toContain("https://example.com");
    expect(result).toContain("Bold Link");
    // Must be a markdown link — either form is acceptable
    expect(result).toMatch(
      /\[\*\*Bold Link\*\*\]\(https:\/\/example\.com\)|\*\*\[Bold Link\]\(https:\/\/example\.com\)\*\*/,
    );
  });
});

// ── Exact bug-report scenario ───────────────────────────────────────────────

test("exact bug-report scenario: issue link in training plan table", async ({
  page,
}) => {
  await loadHarness(page);
  const bugMd = [
    "| Level | Training Need | Rationale |",
    "| --- | --- | --- |",
    "| Foundational | **Git Principles and GitHub Workflows** | [DEMO-127 \u2014 Introduce all roles to GitHub](https://tracker.example.com/browse/DEMO-127) It Creates auditability and safer collaboration for AI-generated artifacts. |",
  ].join("\n");

  const result = await roundTrip(page, bugMd);

  // The issue link must survive serialization as a markdown link
  expect(result).toContain(
    "[DEMO-127 \u2014 Introduce all roles to GitHub](https://tracker.example.com/browse/DEMO-127)",
  );
  // Must NOT be bare text stripped of the link
  expect(result).not.toMatch(
    /(?<!\[)DEMO-127 \u2014 Introduce all roles to GitHub(?!\])/,
  );
  // Other cell content must survive intact
  expect(result).toContain("Git Principles and GitHub Workflows");
  expect(result).toContain("auditability and safer collaboration");
});
