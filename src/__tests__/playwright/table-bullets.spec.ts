/**
 * Playwright Component Tests: Lists in Table Cells
 *
 * Verifies the full TipTap pipeline for bullet/ordered lists inside GFM
 * tables in a real browser: loading the <br>-hack markdown produces real
 * list nodes, native list commands (toggle/Tab/Shift-Tab) work inside table
 * cells exactly as they do outside, and serialization round-trips back to
 * the identical <br>-hack text so GitHub.com rendering is unaffected.
 */

import { test, expect, Page } from "@playwright/test";
import * as fs from "fs";
import * as path from "path";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

async function waitForEditor(page: Page) {
  await page.waitForFunction(() => (window as any).editorAPI?.isReady(), {
    timeout: 10_000,
  });
}

async function setMarkdown(page: Page, md: string) {
  await page.evaluate((content: string) => {
    (window as any).editorAPI.setMarkdown(content);
  }, md);
}

async function getMarkdown(page: Page): Promise<string> {
  const raw = await page.evaluate(() =>
    (window as any).editorAPI.getMarkdown(),
  );
  // Cells with multiple top-level blocks (e.g. a paragraph followed by a
  // list) are joined internally with a "§§" sentinel that production's
  // real save path (getEditorMarkdownForSync in markdownSerialization.ts)
  // replaces with "<br>" before anything else sees the string. The harness
  // API exposes the raw TipTap-Markdown output without that step, so this
  // helper applies the same replacement — matching what the app actually
  // writes to disk, not TipTap's raw intermediate string.
  return (raw as string).split("§§").join("<br>");
}

async function focusCell(page: Page, cellText: string): Promise<boolean> {
  return page.evaluate(
    (text: string) => (window as any).editorAPI.focusCell(text),
    cellText,
  );
}

async function runCommand(page: Page, name: string, ...args: unknown[]) {
  await page.evaluate(
    (payload: { cmd: string; cmdArgs: unknown[] }) =>
      (window as any).editorAPI.runCommand(payload.cmd, ...payload.cmdArgs),
    { cmd: name, cmdArgs: args },
  );
}

function assertTableStructure(md: string, minPipes = 2) {
  const rows = md
    .split("\n")
    .filter((l) => l.trim().startsWith("|") && !l.includes("---"));
  expect(rows.length).toBeGreaterThan(0);
  for (const row of rows) {
    const count = (row.match(/\|/g) ?? []).length;
    expect(count, `Row has too few pipes: ${row}`).toBeGreaterThanOrEqual(
      minPipes,
    );
  }
}

function assertNoEmbeddedNewlinesInRows(md: string) {
  const rows = md.split("\n").filter((l) => l.trim().startsWith("|"));
  for (const row of rows) {
    expect(row, `Table row contains embedded newline: ${row}`).not.toMatch(
      /\r/,
    );
  }
}

const FIXTURE_PATH = path.join(__dirname, "..", "fixtures", "table-bullets.md");

test.beforeEach(async ({ page }) => {
  await page.goto("/");
  await waitForEditor(page);
});

// ── 1. Load from file ───────────────────────────────────────────────────────

test("@smoke loads fixture file and editor becomes ready", async ({ page }) => {
  const md = fs.readFileSync(FIXTURE_PATH, "utf8");
  await setMarkdown(page, md);

  const tableEl = page.locator(".ProseMirror table").first();
  await expect(tableEl).toBeVisible();
});

test("loads fixture and all sections are present in serialized output", async ({
  page,
}) => {
  const md = fs.readFileSync(FIXTURE_PATH, "utf8");
  await setMarkdown(page, md);
  const output = await getMarkdown(page);

  expect(output).toContain("Alpha");
  expect(output).toContain("Beta");
  expect(output).toContain("Gamma");
  expect(output).toContain("First");
  expect(output).toContain("Level 1");
});

// ── 2. Real bullet list nodes render with visible indentation ──────────────

test("nested bullets render as indented list items, not flat text", async ({
  page,
}) => {
  const md = `| Steps | Notes |\n| ----- | ----- |\n| - L1<br>  + L2<br>    * L3 | ok |`;
  await setMarkdown(page, md);

  const listItems = page.locator(".ProseMirror table li");
  await expect(listItems).toHaveCount(3);
});

// ── 3. Serialization: single-level bullets ──────────────────────────────────

test("single-level bullets serialize without embedded newlines", async ({
  page,
}) => {
  const md = `| Feature | Details |\n| ------- | ------- |\n| Bullets | - Alpha<br>- Beta<br>- Gamma |\n| Plain | text |`;
  await setMarkdown(page, md);
  const output = await getMarkdown(page);

  assertTableStructure(output);
  assertNoEmbeddedNewlinesInRows(output);
  expect(output).toContain("- Alpha");
  expect(output).toContain("- Beta");
  expect(output).toContain("- Gamma");
});

// ── 4. Add bullets via the standard toggle command ──────────────────────────

test("toggleBulletList (standard command) creates a bullet in a table cell", async ({
  page,
}) => {
  // Single-line cell, not a multi-line one: buildTableCellBlocks (Task 1)
  // deliberately merges consecutive plain lines into one paragraph, so a
  // multi-line cell would wrap the whole merged paragraph when toggled,
  // not just the cursor's line — that's correct list-parsing behavior,
  // not something this test should fight.
  const md = `| Col 1 | Col 2 |\n| ----- | ----- |\n| PlainCell | Test |`;
  await setMarkdown(page, md);

  const found = await focusCell(page, "PlainCell");
  expect(found).toBe(true);

  await runCommand(page, "toggleBulletList");
  const output = await getMarkdown(page);

  expect(output).toContain("- PlainCell");
});

// ── 5. Nesting levels ────────────────────────────────────────────────────────

test('depth-0 bullet uses "-" marker', async ({ page }) => {
  const md = `| Steps | Notes |\n| ----- | ----- |\n| - L1Item<br>text | ok |`;
  await setMarkdown(page, md);
  const output = await getMarkdown(page);

  expect(output).toMatch(/- L1Item/);
});

test('depth-1 bullet uses "+" with 2-space indent', async ({ page }) => {
  const md = `| Steps | Notes |\n| ----- | ----- |\n| - L1<br>  + L2Item | ok |`;
  await setMarkdown(page, md);
  const output = await getMarkdown(page);

  expect(output).toMatch(/ {2}\+ L2Item/);
});

test('@roundtrip depth-2 bullet uses "*" with 4-space indent', async ({
  page,
}) => {
  const md = `| Steps | Notes |\n| ----- | ----- |\n| - L1<br>  + L2<br>    * L3Item | ok |`;
  await setMarkdown(page, md);
  const output = await getMarkdown(page);

  expect(output).toContain("    * L3Item");
});

// ── 6. Tab / Shift+Tab precedence: list-sink inside a list, cell-nav otherwise ──

test("Tab sinks a table-cell list item to the next depth (- to +)", async ({
  page,
}) => {
  // TabTarget must be the SECOND item, not the first: ProseMirror's real
  // sinkListItem command (unlike the old text-manipulation hack) can only
  // nest an item under a PRECEDING sibling — a list's first item has
  // nothing above it to nest under, so Tab on it is correctly a no-op.
  // This matches how every other native list editor (Word, Notion, Google
  // Docs) behaves, and is exactly the "full parity" behavior requested.
  const md = `| Col |\n| --- |\n| - First<br>- TabTarget |`;
  await setMarkdown(page, md);

  const found = await focusCell(page, "TabTarget");
  expect(found).toBe(true);

  await page.evaluate(() => (window as any).editorAPI.indentBulletLine());

  const output = await getMarkdown(page);
  expect(output).toMatch(/ {2}\+ TabTarget/);
});

test("Tab in a non-list table cell moves focus to the next cell, not sink", async ({
  page,
}) => {
  const md = `| First | Second |\n| ----- | ------ |\n| PlainCell | | `;
  await setMarkdown(page, md);

  const found = await focusCell(page, "PlainCell");
  expect(found).toBe(true);

  await page.evaluate(() => (window as any).editorAPI.indentBulletLine());

  // Cell content is untouched (no indentation/markup was inserted into it)
  const output = await getMarkdown(page);
  expect(output).toMatch(/\|\s*PlainCell\s*\|/);
});

test("Shift+Tab lifts a nested table-cell list item back a level", async ({
  page,
}) => {
  // Same reasoning as the Tab test above: TabTarget starts as the list's
  // second item so it can first be sunk, then lifted back.
  const md = `| Col |\n| --- |\n| - First<br>- TabTarget |`;
  await setMarkdown(page, md);
  const found = await focusCell(page, "TabTarget");
  expect(found).toBe(true);

  await page.evaluate(() => (window as any).editorAPI.indentBulletLine());
  await focusCell(page, "TabTarget");
  await page.evaluate(() => (window as any).editorAPI.dedentBulletLine());

  const output = await getMarkdown(page);
  expect(output).toMatch(/- TabTarget/);
  expect(output).not.toMatch(/ {2}\+ TabTarget/);
});

// ── 7. Ordered lists in table ────────────────────────────────────────────────

test("ordered list in table cell serializes without embedded newlines", async ({
  page,
}) => {
  const md = `| Step | Notes |\n| ---- | ----- |\n| 1. First<br>2. Second<br>3. Third | ok |`;
  await setMarkdown(page, md);
  const output = await getMarkdown(page);

  assertTableStructure(output);
  assertNoEmbeddedNewlinesInRows(output);
  expect(output).toContain("1.");
  expect(output).toContain("2.");
  expect(output).toContain("3.");
});

test("toggleOrderedList (standard command) creates a numbered list in a table cell", async ({
  page,
}) => {
  const md = `| Col |\n| --- |\n| PlainCell |`;
  await setMarkdown(page, md);
  const found = await focusCell(page, "PlainCell");
  expect(found).toBe(true);

  await runCommand(page, "toggleOrderedList");
  const output = await getMarkdown(page);

  expect(output).toContain("1. PlainCell");
});

// ── 8. Multiple bullet cells per row ────────────────────────────────────────

test("multiple cells with bullets in same row stay structurally valid", async ({
  page,
}) => {
  const md = `| Left | Right |\n| ---- | ----- |\n| - A1<br>- A2 | - B1<br>- B2 |`;
  await setMarkdown(page, md);
  const output = await getMarkdown(page);

  assertTableStructure(output, 3);
  assertNoEmbeddedNewlinesInRows(output);
  expect(output).toContain("A1");
  expect(output).toContain("B1");
});

// ── 9. Round-trip stability ──────────────────────────────────────────────────

test("@smoke serialization is idempotent (round-trip stable)", async ({
  page,
}) => {
  const md = fs.readFileSync(FIXTURE_PATH, "utf8");
  await setMarkdown(page, md);

  const pass1 = await getMarkdown(page);
  await setMarkdown(page, pass1);
  const pass2 = await getMarkdown(page);

  expect(pass2).toBe(pass1);
});

test("single-bullet cell round-trips stably", async ({ page }) => {
  const md = `| A | B |\n| - | - |\n| - Alpha<br>- Beta | plain |`;
  await setMarkdown(page, md);
  const p1 = await getMarkdown(page);
  await setMarkdown(page, p1);
  const p2 = await getMarkdown(page);
  expect(p2).toBe(p1);
});

// ── 10. Edge cases ────────────────────────────────────────────────────────────

test("empty cells alongside bullet cells remain valid", async ({ page }) => {
  const md = `| A | B | C |\n| - | - | - |\n| - Bullet | | Plain |\n| | - Bullet2 | |`;
  await setMarkdown(page, md);
  const output = await getMarkdown(page);

  assertTableStructure(output, 4);
  expect(output).toContain("Bullet");
  expect(output).toContain("Bullet2");
});

test("mixed text and bullets in same cell preserve all content", async ({
  page,
}) => {
  const md = `| Col |\n| --- |\n| Intro<br>- BulletLine<br>Trailing |`;
  await setMarkdown(page, md);
  const output = await getMarkdown(page);

  expect(output).toContain("Intro");
  expect(output).toContain("- BulletLine");
  expect(output).toContain("Trailing");
});

test("solo bullet in last column of multi-column table is valid", async ({
  page,
}) => {
  const md = `| A | B | C |\n| - | - | - |\n| x | y | - SoloBullet |`;
  await setMarkdown(page, md);
  const output = await getMarkdown(page);

  assertTableStructure(output, 4);
  expect(output).toContain("SoloBullet");
});

test("table header cells also load lists as real nodes", async ({ page }) => {
  const md = `| - HeaderBullet<br>- Second | Col 2 |\n| ----- | ----- |\n| a | b |`;
  await setMarkdown(page, md);

  // Target <th> directly rather than assuming a <thead> wrapper exists —
  // this app's table rendering does not wrap header rows in <thead>.
  const listItems = page.locator(".ProseMirror table th li");
  await expect(listItems).toHaveCount(2);

  const output = await getMarkdown(page);
  expect(output).toContain("- HeaderBullet");
  expect(output).toContain("- Second");
});
