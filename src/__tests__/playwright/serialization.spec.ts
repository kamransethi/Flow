/**
 * serialization.spec.ts
 *
 * Comprehensive serialization round-trip tests.
 *
 * Tests exercise the full extension set (including the project's custom table
 * serializer, GitHubAlerts, textColor, wikilinks) against all container types
 * and mark combinations.
 *
 * Confirmed bugs under test (expected to fail until fixed):
 *   BUG-1 — underline lost in table cells (saved as <u>)
 *   BUG-2 — textColor (<span style="color:…">) lost in table cells
 *   BUG-3 — link `title` attribute dropped in table cells
 *   BUG-4 — textColor renderChildren() called with no args → empty text in paragraphs
 *
 * Structural risks under test:
 *   RISK-3 — hard break inside blockquote/alert content
 */

import { test, expect, type Page } from "@playwright/test";
import * as path from "path";
import { settle } from "./playwrightWait";

const HARNESS = `file://${path.resolve(__dirname, "harness/serialization.html")}`;

async function loadHarness(page: Page) {
  await page.goto(HARNESS);
  await page.waitForFunction(() => (window as any).editorAPI?.isReady(), {
    timeout: 15_000,
  });
}

async function roundTrip(page: Page, md: string): Promise<string> {
  await page.evaluate((m) => (window as any).editorAPI.setMarkdown(m), md);
  await settle(page);
  return page.evaluate(() => (window as any).editorAPI.getMarkdown());
}

// ── Paragraph baseline (must all pass — these prove the harness is healthy) ──

test.describe("paragraph — baseline marks (harness sanity check)", () => {
  test("plain link round-trips", async ({ page }) => {
    await loadHarness(page);
    const input = "See [example](https://example.com) for details.";
    const result = await roundTrip(page, input);
    expect(result).toContain("[example](https://example.com)");
  });

  test("bold round-trips", async ({ page }) => {
    await loadHarness(page);
    expect(await roundTrip(page, "**bold**")).toContain("**bold**");
  });

  test("italic round-trips", async ({ page }) => {
    await loadHarness(page);
    const result = await roundTrip(page, "*italic*");
    expect(result).toMatch(/[*_]italic[*_]/);
  });

  test("inline code round-trips", async ({ page }) => {
    await loadHarness(page);
    expect(await roundTrip(page, "`code`")).toContain("`code`");
  });

  test("strikethrough round-trips", async ({ page }) => {
    await loadHarness(page);
    expect(await roundTrip(page, "~~struck~~")).toContain("~~struck~~");
  });

  test("underline round-trips in paragraph", async ({ page }) => {
    await loadHarness(page);
    const result = await roundTrip(page, "++underlined++");
    expect(result).toContain("<u>underlined</u>");
  });

  test("link with title round-trips in paragraph", async ({ page }) => {
    await loadHarness(page);
    const input = '[text](https://example.com "My title")';
    const result = await roundTrip(page, input);
    expect(result).toContain("https://example.com");
    expect(result).toContain("My title");
    expect(result).toContain("[text]");
  });

  test("textColor round-trips in paragraph", async ({ page }) => {
    await loadHarness(page);
    const input = 'Before <span style="color: #ff0000">red text</span> after.';
    const result = await roundTrip(page, input);
    expect(result).toContain("red text");
    expect(result).toContain("#ff0000");
  });

  test("wikilink round-trips in paragraph", async ({ page }) => {
    await loadHarness(page);
    const result = await roundTrip(page, "See [[MyNote]] for details.");
    expect(result).toContain("[[MyNote]]");
  });
});

// ── TABLE CELLS — confirmed bugs ─────────────────────────────────────────────

test.describe("table cell — link marks (regression: already fixed)", () => {
  test("plain link survives in table cell", async ({ page }) => {
    await loadHarness(page);
    const input = [
      "| Col |",
      "| --- |",
      "| [Click](https://example.com) |",
    ].join("\n");
    expect(await roundTrip(page, input)).toContain(
      "[Click](https://example.com)",
    );
  });

  test("bold link survives in table cell", async ({ page }) => {
    await loadHarness(page);
    const input = [
      "| Col |",
      "| --- |",
      "| **[Bold Link](https://example.com)** |",
    ].join("\n");
    const result = await roundTrip(page, input);
    expect(result).toContain("https://example.com");
    expect(result).toContain("Bold Link");
    expect(result).toMatch(/\[.*Bold Link.*\]\(https:\/\/example\.com\)/);
  });
});

test.describe("table cell — BUG-1: underline mark", () => {
  test("underline (legacy ++, saved as <u>) survives round-trip in table cell", async ({
    page,
  }) => {
    await loadHarness(page);
    const input = ["| Col |", "| --- |", "| ++underlined++ |"].join("\n");
    const result = await roundTrip(page, input);
    expect(result).toContain("<u>underlined</u>");
  });
});

test.describe("table cell — BUG-2: textColor mark", () => {
  test("colored text survives round-trip in table cell", async ({ page }) => {
    await loadHarness(page);
    const input = [
      "| Col |",
      "| --- |",
      '| <span style="color: #ff0000">red</span> |',
    ].join("\n");
    const result = await roundTrip(page, input);
    expect(result).toContain("red");
    expect(result).toContain("#ff0000");
  });

  test("colored text with surrounding text survives in table cell", async ({
    page,
  }) => {
    await loadHarness(page);
    const input = [
      "| Col |",
      "| --- |",
      '| before <span style="color: #0000ff">blue</span> after |',
    ].join("\n");
    const result = await roundTrip(page, input);
    expect(result).toContain("before");
    expect(result).toContain("after");
    expect(result).toContain("blue");
    expect(result).toContain("#0000ff");
  });
});

test.describe("table cell — BUG-3: link title attribute", () => {
  test("link title attribute survives round-trip in table cell", async ({
    page,
  }) => {
    await loadHarness(page);
    const input = [
      "| Col |",
      "| --- |",
      '| [text](https://example.com "My tooltip") |',
    ].join("\n");
    const result = await roundTrip(page, input);
    expect(result).toContain("https://example.com");
    expect(result).toContain("My tooltip");
    expect(result).toContain("[text]");
  });
});

test.describe("table cell — all other inline marks (comprehensive)", () => {
  test("bold survives", async ({ page }) => {
    await loadHarness(page);
    const input = "| **bold** |\n| --- |\n| cell |";
    expect(await roundTrip(page, input)).toContain("**bold**");
  });

  test("italic survives", async ({ page }) => {
    await loadHarness(page);
    const result = await roundTrip(page, "| *italic* |\n| --- |\n| cell |");
    expect(result).toMatch(/[*_]italic[*_]/);
  });

  test("inline code survives", async ({ page }) => {
    await loadHarness(page);
    expect(await roundTrip(page, "| `code` |\n| --- |\n| cell |")).toContain(
      "`code`",
    );
  });

  test("strikethrough survives", async ({ page }) => {
    await loadHarness(page);
    expect(
      await roundTrip(page, "| ~~struck~~ |\n| --- |\n| cell |"),
    ).toContain("~~struck~~");
  });
});

// ── BLOCKQUOTE — marks in blockquote content ─────────────────────────────────

test.describe("blockquote — inline marks", () => {
  test("plain link survives in blockquote", async ({ page }) => {
    await loadHarness(page);
    const input = "> See [example](https://example.com) for details.";
    const result = await roundTrip(page, input);
    expect(result).toContain("[example](https://example.com)");
  });

  test("bold survives in blockquote", async ({ page }) => {
    await loadHarness(page);
    const result = await roundTrip(page, "> **bold text**");
    expect(result).toContain("**bold text**");
  });

  test("italic survives in blockquote", async ({ page }) => {
    await loadHarness(page);
    const result = await roundTrip(page, "> *italic text*");
    expect(result).toMatch(/[*_]italic text[*_]/);
  });

  test("inline code survives in blockquote", async ({ page }) => {
    await loadHarness(page);
    const result = await roundTrip(page, "> `code`");
    expect(result).toContain("`code`");
  });

  test("underline survives in blockquote", async ({ page }) => {
    await loadHarness(page);
    const result = await roundTrip(page, "> ++underlined++");
    expect(result).toContain("<u>underlined</u>");
  });

  test("strikethrough survives in blockquote", async ({ page }) => {
    await loadHarness(page);
    const result = await roundTrip(page, "> ~~struck~~");
    expect(result).toContain("~~struck~~");
  });

  test("bold link survives in blockquote", async ({ page }) => {
    await loadHarness(page);
    const result = await roundTrip(page, "> **[Bold](https://example.com)**");
    expect(result).toContain("https://example.com");
    expect(result).toContain("Bold");
    expect(result).toMatch(/\[.*Bold.*\]\(https:\/\/example\.com\)/);
  });

  test("nested list inside blockquote", async ({ page }) => {
    await loadHarness(page);
    const input = [
      "> - item one",
      "> - [linked](https://example.com)",
      "> - item three",
    ].join("\n");
    const result = await roundTrip(page, input);
    expect(result).toContain("[linked](https://example.com)");
    expect(result).toContain("item one");
    expect(result).toContain("item three");
  });
});

// ── GITHUB ALERTS — marks inside alert body ──────────────────────────────────

test.describe("github alerts — inline marks in alert body", () => {
  test("plain link survives in NOTE alert", async ({ page }) => {
    await loadHarness(page);
    const input = [
      "> [!NOTE]",
      "> See [example](https://example.com) for details.",
    ].join("\n");
    const result = await roundTrip(page, input);
    expect(result).toContain("[example](https://example.com)");
    expect(result).toMatch(/\[!NOTE\]/);
  });

  test("bold survives in WARNING alert", async ({ page }) => {
    await loadHarness(page);
    const input = ["> [!WARNING]", "> **bold warning**"].join("\n");
    const result = await roundTrip(page, input);
    expect(result).toContain("**bold warning**");
    expect(result).toMatch(/\[!WARNING\]/);
  });

  test("inline code survives in CAUTION alert", async ({ page }) => {
    await loadHarness(page);
    const input = ["> [!CAUTION]", "> Run `npm install` first."].join("\n");
    const result = await roundTrip(page, input);
    expect(result).toContain("`npm install`");
    expect(result).toMatch(/\[!CAUTION\]/);
  });

  test("underline survives in TIP alert", async ({ page }) => {
    await loadHarness(page);
    const input = ["> [!TIP]", "> ++underlined tip++"].join("\n");
    const result = await roundTrip(page, input);
    expect(result).toContain("<u>underlined tip</u>");
    expect(result).toMatch(/\[!TIP\]/);
  });

  test("bold link survives in IMPORTANT alert", async ({ page }) => {
    await loadHarness(page);
    const input = [
      "> [!IMPORTANT]",
      "> See **[the docs](https://example.com)**.",
    ].join("\n");
    const result = await roundTrip(page, input);
    expect(result).toContain("https://example.com");
    expect(result).toContain("the docs");
    expect(result).toMatch(/\[!IMPORTANT\]/);
  });

  test("alert type is preserved (NOTE, WARNING, CAUTION, TIP, IMPORTANT)", async ({
    page,
  }) => {
    for (const alertType of [
      "NOTE",
      "WARNING",
      "CAUTION",
      "TIP",
      "IMPORTANT",
    ]) {
      await loadHarness(page);
      const input = `> [!${alertType}]\n> Content.`;
      const result = await roundTrip(page, input);
      expect(result).toMatch(new RegExp(`\\[!${alertType}\\]`));
    }
  });
});

// ── LIST ITEMS — marks in bullet, ordered, task lists ────────────────────────

test.describe("list items — inline marks", () => {
  test("link survives in bullet list item", async ({ page }) => {
    await loadHarness(page);
    const input = "- [linked item](https://example.com)";
    expect(await roundTrip(page, input)).toContain(
      "[linked item](https://example.com)",
    );
  });

  test("bold survives in ordered list item", async ({ page }) => {
    await loadHarness(page);
    const result = await roundTrip(page, "1. **bold item**");
    expect(result).toContain("**bold item**");
  });

  test("link survives in task list item", async ({ page }) => {
    await loadHarness(page);
    const input = "- [ ] [linked task](https://example.com)";
    const result = await roundTrip(page, input);
    expect(result).toContain("[linked task](https://example.com)");
  });

  test("underline survives in bullet list item", async ({ page }) => {
    await loadHarness(page);
    const result = await roundTrip(page, "- ++underlined item++");
    expect(result).toContain("<u>underlined item</u>");
  });

  test("bold link survives in bullet list item", async ({ page }) => {
    await loadHarness(page);
    const result = await roundTrip(
      page,
      "- **[Bold Link](https://example.com)**",
    );
    expect(result).toContain("https://example.com");
    expect(result).toContain("Bold Link");
    expect(result).toMatch(/\[.*Bold Link.*\]\(https:\/\/example\.com\)/);
  });

  test("mixed marks list with links survives multi-item list", async ({
    page,
  }) => {
    await loadHarness(page);
    const input = [
      "- **Bold item**",
      "- [Link item](https://example.com)",
      "- `code item`",
      "- ~~struck item~~",
    ].join("\n");
    const result = await roundTrip(page, input);
    expect(result).toContain("**Bold item**");
    expect(result).toContain("[Link item](https://example.com)");
    expect(result).toContain("`code item`");
    expect(result).toContain("~~struck item~~");
  });
});

// ── HEADINGS — marks inside headings ─────────────────────────────────────────

test.describe("headings — inline marks", () => {
  test("link survives in H1", async ({ page }) => {
    await loadHarness(page);
    const result = await roundTrip(
      page,
      "# [Linked heading](https://example.com)",
    );
    expect(result).toContain("[Linked heading](https://example.com)");
  });

  test("bold survives in H2", async ({ page }) => {
    await loadHarness(page);
    const result = await roundTrip(page, "## **Bold heading**");
    expect(result).toContain("**Bold heading**");
  });

  test("inline code survives in H3", async ({ page }) => {
    await loadHarness(page);
    const result = await roundTrip(page, "### Use `config.json`");
    expect(result).toContain("`config.json`");
  });
});

// ── COMPLEX NESTING — tables inside paragraphs, multi-cell, multi-row ────────

test.describe("complex table structures", () => {
  test("multi-row table with links in multiple cells", async ({ page }) => {
    await loadHarness(page);
    const input = [
      "| Name | Link |",
      "| --- | --- |",
      "| Alpha | [A](https://a.example.com) |",
      "| Beta | [B](https://b.example.com) |",
      "| Gamma | [C](https://c.example.com) |",
    ].join("\n");
    const result = await roundTrip(page, input);
    expect(result).toContain("[A](https://a.example.com)");
    expect(result).toContain("[B](https://b.example.com)");
    expect(result).toContain("[C](https://c.example.com)");
  });

  test("table with mixed marks per cell", async ({ page }) => {
    await loadHarness(page);
    const input = [
      "| Bold | Italic | Link | Code |",
      "| --- | --- | --- | --- |",
      "| **B** | *I* | [L](https://example.com) | `C` |",
    ].join("\n");
    const result = await roundTrip(page, input);
    expect(result).toContain("**B**");
    expect(result).toMatch(/[*_]I[*_]/);
    expect(result).toContain("[L](https://example.com)");
    expect(result).toContain("`C`");
  });

  test("header cell with link survives", async ({ page }) => {
    await loadHarness(page);
    const input = [
      "| [Linked Header](https://example.com) | B |",
      "| --- | --- |",
      "| cell | cell |",
    ].join("\n");
    expect(await roundTrip(page, input)).toContain(
      "[Linked Header](https://example.com)",
    );
  });
});

// ── WIKILINKS ─────────────────────────────────────────────────────────────────

test.describe("wikilink round-trips", () => {
  test("simple wikilink in paragraph", async ({ page }) => {
    await loadHarness(page);
    const result = await roundTrip(page, "See [[MyNote]] for details.");
    expect(result).toContain("[[MyNote]]");
  });

  test("wikilink with alias in paragraph", async ({ page }) => {
    await loadHarness(page);
    const result = await roundTrip(page, "[[MyNote|Display Text]]");
    expect(result).toContain("[[MyNote|Display Text]]");
  });

  test("embedded wikilink in paragraph", async ({ page }) => {
    await loadHarness(page);
    const result = await roundTrip(page, "![[EmbeddedNote]]");
    expect(result).toContain("![[EmbeddedNote]]");
  });

  test("wikilink survives in bullet list item", async ({ page }) => {
    await loadHarness(page);
    const result = await roundTrip(page, "- See [[RelatedNote]]");
    expect(result).toContain("[[RelatedNote]]");
  });
});

// ── RISK-3: hard break in blockquote / alert ─────────────────────────────────

test.describe("RISK-3: hard break handling in blockquotes and alerts", () => {
  test("hard break inside blockquote paragraph", async ({ page }) => {
    await loadHarness(page);
    const input = "> Line one\\\nLine two";
    const result = await roundTrip(page, input);
    // Both lines should survive; exact whitespace may vary
    expect(result).toContain("Line one");
    expect(result).toContain("Line two");
    expect(result).toMatch(/>/);
  });

  test("hard break inside NOTE alert does not break alert syntax", async ({
    page,
  }) => {
    await loadHarness(page);
    const input = ["> [!NOTE]", "> Line one  ", "> Line two"].join("\n");
    const result = await roundTrip(page, input);
    expect(result).toMatch(/\[!NOTE\]/);
    expect(result).toContain("Line one");
    expect(result).toContain("Line two");
  });
});

// ── Image-only paragraph inside a list item ──────────────────────────────────
//
// `@tiptap/extension-paragraph` unwraps a paragraph whose only token is an
// image, which assumes a block-level image node. CustomImage is inline here,
// so the unwrapped image landed directly under listItem and violated
// `(paragraph | heading) block*`. Pasting such markdown threw an uncaught
// `RangeError: Invalid content for node listItem` and tore down the webview.
// ParagraphMarkdownFix keeps the paragraph wrapper. Unit coverage:
// src/__tests__/extensions/images/imageOnlyParagraphMarkdown.test.ts

test.describe("image-only paragraph inside a list item", () => {
  const md = [
    "1.  Click 'Download Windows installer (64-bit)' for your selected version.",
    "    ",
    "    ![downloads page](https://example.com/win_installer.png)",
    "    ",
    "2.  Once downloaded, execute the installer.",
    "",
  ].join("\n");

  test("inserting it at the cursor does not throw", async ({ page }) => {
    await loadHarness(page);

    const error = await page.evaluate(
      (m) => (window as any).editorAPI.insertMarkdown(m),
      md,
    );

    expect(error).toBeNull();
  });

  test("the image stays wrapped in a paragraph inside the list item", async ({
    page,
  }) => {
    await loadHarness(page);
    await page.evaluate((m) => (window as any).editorAPI.setMarkdown(m), md);

    const childTypes = await page.evaluate(() =>
      (window as any).editorAPI.listItemChildTypes(),
    );

    expect(childTypes).toEqual([["paragraph", "paragraph"], ["paragraph"]]);
  });

  test("the image survives the round trip", async ({ page }) => {
    await loadHarness(page);
    const result = await roundTrip(page, md);
    expect(result).toContain(
      "![downloads page](https://example.com/win_installer.png)",
    );
  });
});
