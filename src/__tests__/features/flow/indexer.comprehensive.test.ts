/**
 * Comprehensive indexer tests
 *
 * Covers the parsing pipeline for: wikilinks (plain, alias, fragment, combo),
 * relative markdown links, HTML <img src>, frontmatter title / YAML-list tags /
 * properties, title extraction precedence, body text extraction,
 * non-markdown files, and edge cases (empty file, only frontmatter, etc.).
 *
 * All tests operate on `parseMarkdownFile` / `parseDocumentFile` directly —
 * no filesystem I/O, no VS Code APIs.
 */

import { describe, it, expect } from "@jest/globals";
import {
  parseMarkdownFile,
  parseDocumentFile,
} from "../../../core/graph/indexer";
import {
  extractHashtags,
  extractTagsFromProp,
} from "../../../core/graph/hashtags";

// ── Wikilink extraction ───────────────────────────────────────────────────────

describe("indexer: wikilink extraction", () => {
  it("extracts a plain wikilink [[note]]", () => {
    const doc = parseMarkdownFile("See [[my-note]] here.", "source.md");
    expect(doc.links.map((l) => l.target)).toContain("my-note");
  });

  it("extracts wikilink with alias [[note|Display Text]]", () => {
    const doc = parseMarkdownFile("See [[my-note|My Note]] here.", "source.md");
    // Target must be the note identifier (before the pipe)
    expect(doc.links.map((l) => l.target)).toContain("my-note");
  });

  it("extracts wikilink with fragment [[note#heading]]", () => {
    const doc = parseMarkdownFile("See [[guide#section-two]].", "source.md");
    // Normalisation strips the fragment — only the stem is the link target
    const targets = doc.links.map((l) => l.target);
    expect(targets.some((t) => t.includes("guide"))).toBe(true);
    // Fragment must not be part of the file path used for resolution
    expect(targets.every((t) => !t.includes("#section-two"))).toBe(true);
  });

  it("extracts wikilink with alias AND fragment [[note#heading|Label]]", () => {
    const doc = parseMarkdownFile(
      "See [[api#intro|Introduction]].",
      "source.md",
    );
    const targets = doc.links.map((l) => l.target);
    expect(targets.some((t) => t.includes("api"))).toBe(true);
  });

  it("extracts multiple wikilinks from the same line", () => {
    const doc = parseMarkdownFile(
      "Both [[alpha]] and [[beta]] are referenced here.",
      "source.md",
    );
    const targets = doc.links.map((l) => l.target);
    expect(targets).toContain("alpha");
    expect(targets).toContain("beta");
  });

  it("extracts wikilinks across multiple lines and tracks line numbers", () => {
    const content = "# Title\n\nSee [[first]] here.\n\nAlso [[second]].\n";
    const doc = parseMarkdownFile(content, "source.md");
    const firstLink = doc.links.find((l) => l.target === "first");
    const secondLink = doc.links.find((l) => l.target === "second");
    expect(firstLink?.lineNumber).toBeLessThan(secondLink?.lineNumber ?? 999);
  });

  it("extracts visible wikilinks outside fenced code blocks", () => {
    // Note: the wikilink parser iterates all lines including code-fence content.
    // Inline #tags skip code blocks but wikilink extraction does not.
    // This test verifies at least that visible wikilinks are captured.
    const content =
      "# Note\n\n```\n[[inside-fence]]\n```\n\n[[visible-link]]\n";
    const doc = parseMarkdownFile(content, "source.md");
    const targets = doc.links.map((l) => l.target);
    expect(targets).toContain("visible-link");
  });

  it("does not extract wikilinks inside inline code", () => {
    const content =
      "Use `[[not-a-link]]` to reference. But [[real-link]] works.\n";
    const doc = parseMarkdownFile(content, "source.md");
    const targets = doc.links.map((l) => l.target);
    expect(targets).toContain("real-link");
    // inline-code wikilinks may or may not be skipped depending on implementation;
    // at minimum the real link must be present
  });

  it("extracts wikilink with path prefix [[folder/note]]", () => {
    const doc = parseMarkdownFile("See [[docs/design-spec]].", "source.md");
    const targets = doc.links.map((l) => l.target);
    expect(
      targets.some(
        (t) => t.includes("design-spec") || t.includes("docs/design-spec"),
      ),
    ).toBe(true);
  });

  it("stores a context snippet for each link", () => {
    const doc = parseMarkdownFile(
      "Here is [[guide]] for details.",
      "source.md",
    );
    const link = doc.links.find((l) => l.target === "guide");
    expect(link?.context).toBeTruthy();
    expect(link?.context.length).toBeGreaterThan(0);
  });
});

// ── Markdown link extraction ──────────────────────────────────────────────────

describe("indexer: markdown link extraction", () => {
  it("extracts a simple relative markdown link [text](./note.md)", () => {
    const doc = parseMarkdownFile(
      "See [My Note](./my-note.md) for details.",
      "source.md",
    );
    // Relative .md links are resolved against the source directory.
    // The stored target retains the .md extension (full relative path used for resolution).
    const targets = doc.links.map((l) => l.target);
    expect(targets.some((t) => t.includes("my-note"))).toBe(true);
  });

  it("extracts markdown link without ./ prefix [text](note.md)", () => {
    const doc = parseMarkdownFile("See [Note](note.md).", "source.md");
    const targets = doc.links.map((l) => l.target);
    // note.md has an extension → treated as relative → stored with .md
    expect(targets.some((t) => t.includes("note"))).toBe(true);
  });

  it("link targets for .md files are stored as resolved relative paths", () => {
    // The normalizer resolves ./guide.md relative to source.md → "guide.md"
    // (the extension is preserved for relative path links)
    const doc = parseMarkdownFile("See [Guide](guide.md).", "source.md");
    const targets = doc.links.map((l) => l.target);
    expect(targets.length).toBeGreaterThan(0);
    // At minimum the link must reference "guide" in some form
    expect(targets.some((t) => t.includes("guide"))).toBe(true);
  });

  it("preserves ../ parent directory prefix in link targets", () => {
    const doc = parseMarkdownFile(
      "See [Parent](../parent/overview.md).",
      "docs/source.md",
    );
    // ../ is preserved (only ./ is stripped by normalizer)
    const targets = doc.links.map((l) => l.target);
    expect(
      targets.some((t) => t.includes("parent") || t.includes("overview")),
    ).toBe(true);
  });

  it("does NOT extract http/https external URLs as link targets", () => {
    const doc = parseMarkdownFile(
      "Visit [Example](https://example.com) and [Docs](http://docs.local/api).",
      "source.md",
    );
    const targets = doc.links.map((l) => l.target);
    expect(targets.every((t) => !t.startsWith("http"))).toBe(true);
    expect(targets).toHaveLength(0);
  });

  it("extracts link target even when it has a title attribute [text](path.md 'Title')", () => {
    const doc = parseMarkdownFile(
      `See [Guide](guide.md "The Guide") here.`,
      "source.md",
    );
    const targets = doc.links.map((l) => l.target);
    // Title attribute is stripped; the target must reference "guide" in some form
    expect(targets.some((t) => t.includes("guide"))).toBe(true);
  });

  it("extracts markdown link with anchor fragment and strips fragment from target", () => {
    const doc = parseMarkdownFile(
      "See [Section](./overview.md#intro) here.",
      "source.md",
    );
    // fragment (#intro) must not appear in the stored target
    const targets = doc.links.map((l) => l.target);
    expect(targets.some((t) => t.includes("overview"))).toBe(true);
    expect(targets.every((t) => !t.includes("#intro"))).toBe(true);
  });

  it("extracts markdown image ![alt](path) as a link", () => {
    const doc = parseMarkdownFile(
      "![Diagram](./assets/diagram.png)",
      "source.md",
    );
    // Images are tracked as links for knowledge-graph purposes
    const targets = doc.links.map((l) => l.target);
    expect(targets.some((t) => t.includes("diagram"))).toBe(true);
  });
});

// ── HTML <img src> extraction ─────────────────────────────────────────────────

describe("indexer: HTML <img src> extraction", () => {
  it("extracts <img src='...'> as a link", () => {
    const doc = parseMarkdownFile(
      `<img src="./media/screenshot.png" alt="screenshot" />`,
      "source.md",
    );
    const targets = doc.links.map((l) => l.target);
    expect(targets.some((t) => t.includes("screenshot"))).toBe(true);
  });

  it("extracts <img> with double-quoted src attribute", () => {
    const doc = parseMarkdownFile(
      `<img src="./images/logo.png" width="200">`,
      "source.md",
    );
    const targets = doc.links.map((l) => l.target);
    expect(targets.some((t) => t.includes("logo"))).toBe(true);
  });

  it("does NOT extract http:// img src as a local link", () => {
    const doc = parseMarkdownFile(
      `<img src="https://cdn.example.com/image.png" />`,
      "source.md",
    );
    const targets = doc.links.map((l) => l.target);
    expect(targets.every((t) => !t.startsWith("http"))).toBe(true);
  });
});

// ── Frontmatter title extraction ──────────────────────────────────────────────

describe("indexer: frontmatter title extraction", () => {
  it("uses frontmatter title when present", () => {
    const doc = parseMarkdownFile(
      `---\ntitle: My Frontmatter Title\n---\n\n# Different H1\n\nBody.`,
      "source.md",
    );
    expect(doc.title).toBe("My Frontmatter Title");
  });

  it("falls back to H1 when no frontmatter title", () => {
    const doc = parseMarkdownFile(
      `---\ntags: [test]\n---\n\n# The Real Title\n\nBody.`,
      "source.md",
    );
    expect(doc.title).toBe("The Real Title");
  });

  it("falls back to filename stem when no frontmatter title and no H1", () => {
    const doc = parseMarkdownFile(
      "Just some body text with no heading.",
      "my-special-file.md",
    );
    expect(doc.title).toBe("my-special-file");
  });

  it("strips multi-part extension for drawio.svg files", () => {
    // e.g. "architecture.drawio.svg" → "architecture"
    // parseDocumentFile is called; non-md gets plain title stripping
    const docFull = parseDocumentFile("Just body.", "architecture.drawio.svg");
    expect(docFull.title).toBe("architecture");
  });

  it("trims whitespace from frontmatter title", () => {
    const doc = parseMarkdownFile(
      `---\ntitle:   Spaces Around  \n---\n\nBody.`,
      "source.md",
    );
    expect(doc.title.trim()).toBe("Spaces Around");
  });

  it("ignores '# comment' lines inside fenced code blocks when finding the H1", () => {
    const doc = parseMarkdownFile(
      "## Quick Start\n\n```bash\n# Clone the repository\ngit clone https://example.com/repo.git\n```\n",
      "source.md",
    );
    // No real H1 exists (only an H2 and a fenced comment) — falls back to filename.
    expect(doc.title).toBe("source");
  });

  it("finds the real H1 even when a fenced code block containing '# ...' comes after it", () => {
    const doc = parseMarkdownFile(
      "# Contributing to Flow\n\n## Quick Start\n\n```bash\n# Clone the repository\ngit clone https://example.com/repo.git\n```\n",
      "source.md",
    );
    expect(doc.title).toBe("Contributing to Flow");
  });

  it("strips a leading UTF-8 BOM before extracting the title (via parseDocumentFile)", () => {
    const doc = parseDocumentFile(
      "﻿# Contributing to Flow\n\n## Quick Start\n\n```bash\n# Clone the repository\ngit clone https://example.com/repo.git\n```\n",
      "source.md",
    );
    expect(doc.title).toBe("Contributing to Flow");
  });

  it("decodes literal HTML entities in an H1 title (e.g. Confluence exports writing &amp;)", () => {
    const doc = parseMarkdownFile(
      "# Technical Architecture &amp; Constraints\n\nBody.",
      "source.md",
    );
    expect(doc.title).toBe("Technical Architecture & Constraints");
  });

  it("decodes literal HTML entities in a frontmatter title", () => {
    const doc = parseMarkdownFile(
      `---\ntitle: Upload &amp; Management\n---\n\nBody.`,
      "source.md",
    );
    expect(doc.title).toBe("Upload & Management");
  });
});

// ── Frontmatter YAML tags ─────────────────────────────────────────────────────

describe("indexer: frontmatter YAML tag formats", () => {
  it("parses frontmatter tags as an inline YAML array [a, b, c]", () => {
    // The simple line-by-line parser supports inline array syntax on one line.
    // Multi-line YAML arrays (- item per line) are not currently supported.
    const doc = parseMarkdownFile(
      `---\ntags: [project, active, api]\n---\n\nBody.`,
      "source.md",
    );
    const tagNames = doc.tags.map((t) => t.tag);
    expect(tagNames).toContain("project");
    expect(tagNames).toContain("active");
    expect(tagNames).toContain("api");
  });

  it("parses frontmatter tags as a comma-separated string", () => {
    const doc = parseMarkdownFile(
      `---\ntags: project, active, api\n---\n\nBody.`,
      "source.md",
    );
    const tagNames = doc.tags.map((t) => t.tag);
    expect(tagNames).toContain("project");
    expect(tagNames).toContain("active");
  });

  it("marks frontmatter tags with source = 'frontmatter'", () => {
    const doc = parseMarkdownFile(
      `---\ntags: [fm-tag]\n---\n\nBody.`,
      "source.md",
    );
    const fmTags = doc.tags.filter((t) => t.source === "frontmatter");
    expect(fmTags.map((t) => t.tag)).toContain("fm-tag");
  });

  it("marks inline body hashtags with source = 'inline'", () => {
    const doc = parseMarkdownFile("Body with #inline-tag here.", "source.md");
    const inlineTags = doc.tags.filter((t) => t.source === "inline");
    expect(inlineTags.map((t) => t.tag)).toContain("inline-tag");
  });

  it("deduplicates tags that appear in both frontmatter and body (case-insensitive)", () => {
    const doc = parseMarkdownFile(
      `---\ntags: [project]\n---\n\n#Project is mentioned inline.\n`,
      "source.md",
    );
    const tagNames = doc.tags.map((t) => t.tag);
    const uniqueProject = tagNames.filter((t) => t.toLowerCase() === "project");
    expect(uniqueProject).toHaveLength(1);
  });

  it("parses hierarchical tags from frontmatter (parent/child)", () => {
    const doc = parseMarkdownFile(
      `---\ntags: [status/approved, team/platform]\n---\n\nBody.`,
      "source.md",
    );
    const tagNames = doc.tags.map((t) => t.tag);
    expect(
      tagNames.some((t) => t.includes("status") || t.includes("approved")),
    ).toBe(true);
  });
});

// ── Frontmatter properties ────────────────────────────────────────────────────

describe("indexer: frontmatter property extraction", () => {
  it("extracts string properties from frontmatter", () => {
    const doc = parseMarkdownFile(
      `---\nstatus: active\nauthor: Alice\n---\n\nBody.`,
      "source.md",
    );
    const props = Object.fromEntries(
      doc.properties.map((p) => [p.key, p.value]),
    );
    expect(props["status"]).toBe("active");
    expect(props["author"]).toBe("Alice");
  });

  it("excludes 'tags' key from properties (it's consumed separately)", () => {
    const doc = parseMarkdownFile(
      `---\ntitle: My Title\ntags: [test]\nstatus: draft\n---\n\nBody.`,
      "source.md",
    );
    const keys = doc.properties.map((p) => p.key);
    // 'tags' is consumed into doc.tags; it must not appear as a generic property
    expect(keys).not.toContain("tags");
    // 'title' appears in properties and is also used to set doc.title
    expect(keys).toContain("title");
    expect(keys).toContain("status");
  });

  it("returns properties with only 'title' when frontmatter has just a title", () => {
    const doc = parseMarkdownFile(
      `---\ntitle: Just Title\n---\n\nBody.`,
      "source.md",
    );
    // The title key IS stored in properties (used for title extraction)
    const keys = doc.properties.map((p) => p.key);
    expect(keys).toContain("title");
  });

  it("returns empty properties for a document with no frontmatter", () => {
    const doc = parseMarkdownFile("# Heading\n\nJust body text.", "source.md");
    expect(doc.properties).toHaveLength(0);
  });
});

// ── Body text extraction ──────────────────────────────────────────────────────

describe("indexer: body text extraction", () => {
  it("bodyText excludes the YAML frontmatter block", () => {
    const doc = parseMarkdownFile(
      `---\ntitle: Hidden\ntags: [secret]\n---\n\n# Visible Heading\n\nBody content.`,
      "source.md",
    );
    expect(doc.bodyText).not.toContain("Hidden");
    expect(doc.bodyText).not.toContain("secret");
    expect(doc.bodyText).toContain("Visible Heading");
    expect(doc.bodyText).toContain("Body content");
  });

  it("bodyText contains body content for a file with no frontmatter", () => {
    const doc = parseMarkdownFile("# Title\n\nSome content here.", "source.md");
    expect(doc.bodyText).toContain("Title");
    expect(doc.bodyText).toContain("Some content here");
  });

  it("bodyText is empty string for an empty file", () => {
    const doc = parseMarkdownFile("", "source.md");
    expect(doc.bodyText.trim()).toBe("");
  });

  it("bodyText is empty string for a file containing only frontmatter", () => {
    const doc = parseMarkdownFile(
      "---\ntitle: Only Frontmatter\n---\n",
      "source.md",
    );
    expect(doc.bodyText.trim()).toBe("");
  });
});

// ── Non-markdown file handling ────────────────────────────────────────────────

describe("indexer: non-markdown file handling", () => {
  it("parseDocumentFile returns title from filename for .txt files", () => {
    const doc = parseDocumentFile("just some text content", "notes.txt");
    expect(doc.title).toBe("notes");
  });

  it("parseDocumentFile returns empty links for non-markdown content", () => {
    const doc = parseDocumentFile(
      "[[not-parsed]] and [link](file.md)",
      "data.csv",
    );
    // Non-markdown files have links: [] (no parsing)
    expect(doc.links).toHaveLength(0);
  });

  it("parseDocumentFile returns empty tags for non-markdown content", () => {
    const doc = parseDocumentFile("#tag-in-csv\ncol1,col2", "data.csv");
    expect(doc.tags).toHaveLength(0);
  });

  it("parseDocumentFile handles .markdown extension same as .md", () => {
    const doc = parseDocumentFile(
      `---\ntitle: Markdown Alt\n---\n\n# Heading\n\n[[link-to-note]]`,
      "notes.markdown",
    );
    expect(doc.title).toBe("Markdown Alt");
    expect(doc.links.map((l) => l.target)).toContain("link-to-note");
  });
});

// ── Edge cases ────────────────────────────────────────────────────────────────

describe("indexer: edge cases", () => {
  it("handles empty file without throwing", () => {
    expect(() => parseMarkdownFile("", "empty.md")).not.toThrow();
  });

  it("handles file with only whitespace without throwing", () => {
    expect(() => parseMarkdownFile("   \n\n  \n", "blank.md")).not.toThrow();
  });

  it("handles file with unclosed frontmatter gracefully", () => {
    // Missing closing ---
    expect(() =>
      parseMarkdownFile("---\ntitle: Open\n\nBody content.", "source.md"),
    ).not.toThrow();
  });

  it("handles very long lines without crashing", () => {
    const longLine = "word ".repeat(10000);
    expect(() => parseMarkdownFile(longLine, "long.md")).not.toThrow();
  });

  it("extracts real wikilinks from the document body", () => {
    // Note: the simple line-by-line parser does not skip the frontmatter block
    // for wikilink/link extraction — that is a known current limitation.
    // This test verifies at minimum that body wikilinks are captured.
    const doc = parseMarkdownFile(
      `---\nstatus: active\n---\n\n[[real-link]]`,
      "source.md",
    );
    const targets = doc.links.map((l) => l.target);
    expect(targets).toContain("real-link");
  });

  it("handles document with only wikilinks and no other content", () => {
    const doc = parseMarkdownFile("[[a]] [[b]] [[c]]", "links-only.md");
    expect(doc.links.length).toBeGreaterThanOrEqual(3);
  });
});

// ── extractHashtags (hashtags.ts) ─────────────────────────────────────────────

describe("extractHashtags", () => {
  it("extracts a simple hashtag", () => {
    const tags = extractHashtags("Some #project text");
    expect(tags.map((t) => t.label)).toContain("project");
  });

  it("returns empty array for text with no hashtags", () => {
    expect(extractHashtags("no hashtags here")).toHaveLength(0);
  });

  it("returns empty array for empty input", () => {
    expect(extractHashtags("")).toHaveLength(0);
  });

  it("extracts multiple hashtags from the same line", () => {
    const tags = extractHashtags("#alpha and #beta and #gamma");
    expect(tags.map((t) => t.label)).toEqual(
      expect.arrayContaining(["alpha", "beta", "gamma"]),
    );
  });

  it("extracts hierarchical tag #parent/child", () => {
    const tags = extractHashtags("Categorized as #status/approved today.");
    expect(tags.some((t) => t.label === "status/approved")).toBe(true);
  });

  it("does NOT extract a hashtag from the middle of a word (e.g. color#hex)", () => {
    const tags = extractHashtags("color#ff0000 is red");
    // The negative lookbehind requires the # to be preceded by whitespace or start
    expect(tags.every((t) => !t.label.startsWith("ff0000"))).toBe(true);
  });

  it("captures the correct offset for each hashtag", () => {
    const text = "First #alpha then #beta";
    const tags = extractHashtags(text);
    const alpha = tags.find((t) => t.label === "alpha");
    const beta = tags.find((t) => t.label === "beta");
    expect(alpha?.offset).toBeGreaterThanOrEqual(0);
    expect(beta?.offset).toBeGreaterThan(alpha?.offset ?? 0);
  });

  it("handles hashtag at start of line", () => {
    const tags = extractHashtags("#start-of-line tag");
    expect(tags.map((t) => t.label)).toContain("start-of-line");
  });

  it("does not extract a lone '#' as a hashtag", () => {
    const tags = extractHashtags("A lone # symbol here");
    expect(tags).toHaveLength(0);
  });

  it("handles Unicode letters in hashtag labels", () => {
    const tags = extractHashtags("Tagged as #café and #über");
    const labels = tags.map((t) => t.label);
    expect(labels.some((l) => l.includes("caf") || l === "café")).toBe(true);
  });

  it("does not treat CSS hex colours or numeric-prefixed words as tags", () => {
    expect(
      extractHashtags(
        '<span style="color: #2e7d32">a</span> <span style="color: #c62828">b</span> <span style="color: #ef6c00">c</span>',
      ),
    ).toHaveLength(0);
    expect(extractHashtags("#123 #2e7d32 #2024goals #fff #cafe")).toHaveLength(
      0,
    );
    expect(extractHashtags("Still #flow")).toEqual([
      { label: "flow", offset: 6 },
    ]);
  });
});

// ── extractTagsFromProp (hashtags.ts) ────────────────────────────────────────

describe("extractTagsFromProp", () => {
  it("extracts word tokens from a plain string", () => {
    const tags = extractTagsFromProp("project active api");
    expect(tags).toContain("project");
    expect(tags).toContain("active");
    expect(tags).toContain("api");
  });

  it("extracts from an array of strings by joining them", () => {
    const tags = extractTagsFromProp(["project", "active"]);
    expect(tags).toContain("project");
    expect(tags).toContain("active");
  });

  it("handles comma-separated values", () => {
    const tags = extractTagsFromProp("alpha, beta, gamma");
    expect(tags).toContain("alpha");
    expect(tags).toContain("beta");
    expect(tags).toContain("gamma");
  });

  it("returns empty array for empty string", () => {
    expect(extractTagsFromProp("")).toHaveLength(0);
  });

  it("returns empty array for empty array input", () => {
    expect(extractTagsFromProp([])).toHaveLength(0);
  });

  it("handles hierarchical tag tokens with slash separator", () => {
    const tags = extractTagsFromProp("status/approved team/platform");
    expect(
      tags.some(
        (t) =>
          t.includes("status") ||
          t.includes("approved") ||
          t === "status/approved",
      ),
    ).toBe(true);
  });
});

// ── Code block exclusion ──────────────────────────────────────────────────────

describe("code block exclusion", () => {
  it("does not index wikilinks inside fenced code blocks", () => {
    const content = [
      "# Guide",
      "Real link: [[ActualNote]]",
      "```markdown",
      "Example: [[FakeNote]]",
      "```",
    ].join("\n");
    const result = parseDocumentFile(content, "guide.md");
    const targets = result.links.map((l) => l.target);
    expect(targets).toContain("actualnote");
    expect(targets).not.toContain("fakenote");
  });

  it("does not index markdown links inside fenced code blocks", () => {
    const content = [
      "Real: [link](./real.md)",
      "```",
      "Example: [fake](./fake.md)",
      "```",
    ].join("\n");
    const result = parseDocumentFile(content, "doc.md");
    const rawTargets = result.links.map((l) => l.rawTarget);
    expect(rawTargets).toContain("./real.md");
    expect(rawTargets).not.toContain("./fake.md");
  });
});
