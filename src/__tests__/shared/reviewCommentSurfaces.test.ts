/**
 * Spec 203 AC-003: comment content is never document content across the
 * indexer, linter, search, chunks, headings, word count and export.
 */
import { parseMarkdownFile } from "../../core/graph/indexer";
import { extractHeadings } from "../../shared/headingUtils";
import { lintMarkdown } from "../../services/markdownSyntax/markdownLinter";
import { calculateStats } from "../../features/wordCount";
import { chunkMarkdown } from "../../core/graph/semanticChunker";
import { stripObsidianComments } from "../../shared/reviewComments";

const COMMENTED = [
  "# Public title",
  "",
  "Visible body %% Dana: hidden [[secret-link]] #secret-tag # Fake Heading %% here.",
  "",
  "%% Priya: block comment with [[another-secret]] and #hidden-tag %%",
  "",
  "```ofk",
  "%% ofk 1",
  "```",
  "",
].join("\n");

describe("content surfaces exclude Obsidian comment content", () => {
  it("indexer: links, tags, title and headings exclude comments", () => {
    const parsed = parseMarkdownFile(COMMENTED, "doc.md");
    expect(parsed.links).toEqual([]);
    expect(parsed.tags).toEqual([]);
    expect(parsed.title).toBe("Public title");
    expect(parsed.bodyText).not.toContain("secret-link");
    expect(parsed.bodyText).not.toContain("secret-tag");
    expect(parsed.bodyText).toContain("Visible body");
    expect(parsed.headings?.map((h) => h.text)).toEqual(["Public title"]);
  });

  it("heading text excludes comments", () => {
    const headings = extractHeadings("## Title %% Dana: heading note %%\n");
    expect(headings.map((h) => h.text)).toEqual(["Title"]);
  });

  it("multiline block comments hide heading-like lines", () => {
    const headings = extractHeadings(
      "# Real\n\n%%\n# Fake heading\n%%\n\n## Also real\n",
    );
    expect(headings.map((h) => h.text)).toEqual(["Real", "Also real"]);
  });

  it("block ids in comments are not indexed", () => {
    const parsed = parseMarkdownFile(
      "Text ^real-id\n\n%% Dana: hidden ^secret-id %%\n",
      "doc.md",
    );
    expect(parsed.blocks).toEqual(["real-id"]);
  });

  it("linter reports nothing for comment content", () => {
    const findings = lintMarkdown(
      "Text %% A: [[broken ==highlight== <mark> unclosed %% ok\n",
    );
    expect(findings).toEqual([]);
  });

  it("semantic chunks exclude comment text", () => {
    const chunks = chunkMarkdown(COMMENTED);
    for (const chunk of chunks) {
      expect(chunk.text).not.toContain("secret-link");
      expect(chunk.text).not.toContain("hidden-tag");
      expect(chunk.headerPath).not.toContain("hidden");
    }
    expect(chunks.some((c) => c.text.includes("Visible body"))).toBe(true);
  });

  it("word count excludes comment text", () => {
    const stats = calculateStats("One two %% A: hidden words here %% three\n");
    expect(stats.words).toBe(3);
    expect(stats.characters).toBe("One two  three".length + 1); // newline
  });

  it("stripping comments preserves line breaks", () => {
    const stripped = stripObsidianComments("a %% A: x %% b\nc\n");
    expect(stripped).toBe("a  b\nc\n");
  });
});
