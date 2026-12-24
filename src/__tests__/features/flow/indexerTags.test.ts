import { describe, expect, it } from "@jest/globals";
import * as fs from "fs";
import * as path from "path";
import { parseMarkdownFile } from "../../../core/graph/indexer";

describe("indexer tag extraction (Foam-aligned)", () => {
  it("finds inline hashtags in body text", () => {
    const doc = parseMarkdownFile(
      `# Note

Some #text with #tags and #care-about here.
`,
      "note.md",
    );
    expect(doc.tags.map((t) => t.tag)).toEqual(["text", "tags", "care-about"]);
  });

  it("skips hashtags inside fenced code blocks", () => {
    const doc = parseMarkdownFile(
      `# Note

#visible

\`\`\`
#hidden
\`\`\`
`,
      "note.md",
    );
    expect(doc.tags.map((t) => t.tag)).toEqual(["visible"]);
  });

  it("parses YAML tags as comma-separated tokens", () => {
    const doc = parseMarkdownFile(
      `---
tags: hello, world  this_is_good
---
Body #inline
`,
      "note.md",
    );
    expect(doc.tags.map((t) => t.tag)).toEqual(
      expect.arrayContaining(["hello", "world", "this_is_good", "inline"]),
    );
  });

  it("parses hierarchical tags", () => {
    const doc = parseMarkdownFile(
      `# Note\n\nUses #parent/child here.\n`,
      "note.md",
    );
    expect(doc.tags.some((t) => t.tag === "parent/child")).toBe(true);
  });

  it("deduplicates tags case-insensitively", () => {
    const doc = parseMarkdownFile(`# Note\n\n#Tag and #tag\n`, "note.md");
    expect(doc.tags).toHaveLength(1);
    expect(doc.tags[0].tag).toBe("Tag");
  });

  describe("non-string frontmatter tags", () => {
    const tagsOf = (md: string): string[] =>
      parseMarkdownFile(md, "note.md").tags.map((t) => t.tag);

    it("ignores the unfilled template placeholder `[{tags}]` (issue 151)", () => {
      const template = fs.readFileSync(
        path.resolve(__dirname, "fixtures/learning-template.md"),
        "utf-8",
      );
      expect(() =>
        parseMarkdownFile(template, "learning-template.md"),
      ).not.toThrow();
      expect(tagsOf(template)).toEqual([]);
    });

    it("keeps strings and numbers/booleans as strings, drops null, objects and nested arrays", () => {
      const md = `---
tags: [2024, true, null, [a], {b: c}, valid, "  spaced  ", ""]
---
Body
`;
      expect(tagsOf(md)).toEqual(["2024", "true", "valid", "spaced"]);
    });

    it("ignores a mapping value instead of producing [object Object]", () => {
      const tags = tagsOf(`---\ntags: {a: b}\n---\nBody #inline\n`);
      expect(tags).toEqual(["inline"]);
    });

    it("still dedupes a frontmatter tag against an inline tag case-insensitively", () => {
      const doc = parseMarkdownFile(
        `---\ntags: [Alpha, 2024]\n---\nBody #alpha #ALPHA\n`,
        "note.md",
      );
      expect(doc.tags.map((t) => t.tag)).toEqual(["Alpha", "2024"]);
    });
  });
});
