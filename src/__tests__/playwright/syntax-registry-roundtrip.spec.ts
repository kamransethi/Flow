/**
 * Playwright: Syntax registry round-trip (spec 120, FR-003)
 *
 * Every hand-writable `SYNTAX_FEATURES` example — the Markdown the repo skill
 * teaches agents to write — must survive a real open/save through the editor
 * unchanged. The editor is the source of truth: if one of these fails, fix
 * the example in src/services/markdownSyntax/syntaxRegistry.ts, not the test.
 *
 * Runs against syntax-roundtrip.html, which mounts the PRODUCTION extension
 * list and load/save pipeline (frontmatter split/rejoin, HTML comment
 * preservation on) — see harness/syntax-roundtrip-harness.ts. The lighter
 * index.html harness lacks most of the extended-syntax extensions.
 */

import { test, expect, Page } from "@playwright/test";
import { SYNTAX_FEATURES } from "../../services/markdownSyntax";

interface SyntaxRoundtripAPI {
  isReady(): boolean;
  setMarkdown(md: string): void;
  getMarkdown(): string;
}

type HarnessWindow = Window & { editorAPI?: SyntaxRoundtripAPI };

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

async function waitForEditor(page: Page) {
  await page.waitForFunction(
    () => (window as HarnessWindow).editorAPI?.isReady() === true,
    undefined,
    { timeout: 10_000 },
  );
}

async function setMarkdown(page: Page, md: string) {
  await page.evaluate((content: string) => {
    (window as HarnessWindow).editorAPI?.setMarkdown(content);
  }, md);
}

/**
 * Production save output. Unlike table-bullets.spec.ts, no "§§" → "<br>"
 * replacement is needed here: the harness calls the real
 * getEditorMarkdownForSync, which already performs it.
 */
async function getMarkdown(page: Page): Promise<string> {
  return page.evaluate(
    () => (window as HarnessWindow).editorAPI?.getMarkdown() ?? "",
  );
}

/**
 * Ignore only trailing whitespace on lines, trailing newlines, and leading
 * newlines. The leading-newline allowance exists because the GFM table
 * serializer prefixes every table with "\n" as a block separator
 * (renderTableToMarkdownWithBreaks, `let out = "\n"`), so a document that
 * *starts* with a table gains one leading blank line on save. That is a
 * document-position artifact, not a change to the example's own text.
 */
function normalize(md: string): string {
  return md
    .split("\n")
    .map((line) => line.replace(/\s+$/, ""))
    .join("\n")
    .replace(/^\n+/, "")
    .replace(/\n+$/, "");
}

test.beforeEach(async ({ page }) => {
  await page.goto("/syntax-roundtrip.html");
  await waitForEditor(page);
});

// ---------------------------------------------------------------------------
// One round-trip test per hand-writable registry example
// ---------------------------------------------------------------------------

const HAND_WRITABLE = SYNTAX_FEATURES.filter((f) => f.handWritable);

test("syntax registry has hand-writable examples to round-trip", () => {
  expect(HAND_WRITABLE.length).toBeGreaterThan(0);
  for (const feature of HAND_WRITABLE) {
    expect(feature.example, feature.id).not.toBe("");
  }
});

for (const feature of HAND_WRITABLE) {
  test(`@roundtrip syntax registry: ${feature.id} round-trips unchanged`, async ({
    page,
  }) => {
    await setMarkdown(page, feature.example);
    const output = await getMarkdown(page);
    expect(normalize(output)).toBe(normalize(feature.example));
  });
}

// ---------------------------------------------------------------------------
// The examples must not only survive — they must render as the feature
// ---------------------------------------------------------------------------

function exampleOf(id: string): string {
  const feature = SYNTAX_FEATURES.find((f) => f.id === id);
  if (!feature) throw new Error(`No syntax feature "${id}"`);
  return feature.example;
}

test("@roundtrip syntax registry: panels example renders as panels with icons", async ({
  page,
}) => {
  await setMarkdown(page, exampleOf("panels"));

  // The panels marker lands on the table's wrapper and, since TipTap 3.32,
  // on the table too (see panelsCellDecorations.ts). Use the outermost one.
  const marked = page.locator('.ProseMirror [data-display-mode="panels"]');
  await expect(marked.first()).toBeVisible();
  const panels = marked.first();

  // Each card's `:icon:` shortcode is recognised: a codicon renders in its
  // place and the shortcode is not shown as text. Asserts the visible result
  // only, so panels' internal DOM structure can change freely.
  await expect(panels.locator(".codicon-check")).toHaveCount(1);
  await expect(panels.locator(".codicon-warning")).toHaveCount(1);
  await expect(panels).not.toContainText(":check:");
  await expect(panels).not.toContainText(":warning:");
  await expect(panels).toContainText("Option A");
  await expect(panels).toContainText("Option B");

  // Spec 121: the `:icon[ph:rocket-bold]:` card renders an inline SVG from
  // the generated Phosphor glyphs (not the missing-icon fallback), sized
  // like the codicon glyphs next to it.
  const phGlyph = panels.locator(".panel-icon-glyph.icon-svg");
  await expect(phGlyph).toHaveCount(1);
  await expect(phGlyph.locator("svg")).toHaveCount(1);
  await expect(phGlyph).not.toHaveClass(/icon-missing/);
  await expect(panels).not.toContainText(":icon[");
  await expect(panels).toContainText("Option C");
  const box = async (sel: string) => {
    const b = await panels.locator(sel).first().boundingBox();
    if (!b) throw new Error(`${sel} has no layout box`);
    return b;
  };
  const codicon = await box(".panel-icon-glyph.codicon-check");
  const svg = await box(".panel-icon-glyph.icon-svg svg");
  expect(Math.abs(svg.height - codicon.height)).toBeLessThanOrEqual(2);
  expect(Math.abs(svg.width - codicon.width)).toBeLessThanOrEqual(2);
});

/**
 * A selector that only matches when the example parsed into the feature's
 * real node/mark — guards against an example "round-tripping" merely because
 * it survived as literal text.
 */
const RENDERS_AS: Record<string, string> = {
  highlight: "mark.highlight",
  "text-color": 'span[style*="color"]',
  "table-line-breaks": "table td p br",
  "image-size": 'img.markdown-image[style*="width: 400px"]',
  alerts: 'blockquote.github-alert[data-alert-type="WARNING"]',
  wikilinks: "[data-wikilink]:not([data-wikilink-embedded])",
  // An embed alone in its paragraph renders as the document embed card
  // (397b45f9); inline embeds keep the data-wikilink-embedded chip.
  embeds:
    '[data-wikilink][data-wikilink-embedded], .wikilink-embed-host .ui-embed-card[data-embed-type="document"]',
  "html-comments": "[data-html-comment-block], [data-html-comment-inline]",
  "review-comments":
    '[data-obsidian-comment="inline"], [data-obsidian-comment="block"]',
  toc: ".toc-block",
  "task-lists": 'ul[data-type="taskList"] li[data-checked]',
  mermaid: ".mermaid-split-wrapper",
  ofk: ".ofk-split-wrapper",
};

test("every hand-writable feature except panels/frontmatter has a renders-as check", () => {
  const covered = new Set([
    ...Object.keys(RENDERS_AS),
    "panels",
    "frontmatter",
  ]);
  for (const feature of HAND_WRITABLE) {
    expect(covered.has(feature.id), feature.id).toBe(true);
  }
});

for (const [id, selector] of Object.entries(RENDERS_AS)) {
  test(`@roundtrip syntax registry: ${id} example renders as the feature`, async ({
    page,
  }) => {
    await setMarkdown(page, exampleOf(id));
    await expect(
      page.locator(".ProseMirror").locator(selector).first(),
    ).toBeAttached();
  });
}

test("@roundtrip syntax registry: frontmatter example is split off, not rendered as body", async ({
  page,
}) => {
  await setMarkdown(page, exampleOf("frontmatter"));
  // Without the FrontmatterService split, `status: draft\n---` would parse as
  // a setext H2 (and the opening `---` as a horizontal rule).
  await expect(page.locator(".ProseMirror h2, .ProseMirror hr")).toHaveCount(0);
  await expect(page.locator(".ProseMirror")).not.toContainText("Release plan");
});
