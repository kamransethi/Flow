/** @jest-environment jsdom */

/**
 * Round-trip fixture (content review §11): one Markdown file with every
 * element Flow supports, written in canonical form. Open → save must give the
 * same bytes. A second table pins the documented normalisations (§10.3).
 *
 * `save` is exactly the save path: parse under the production extension set,
 * then `getEditorMarkdownForSync` (per-block serialize, sentinel clean-up,
 * compressMarkdown) with default settings — not the
 * `sanitizeSerializedMarkdown` fallback (spec 135).
 */

import * as fs from "fs";
import * as path from "path";
import type { JSONContent } from "@tiptap/core";
import { productionMarkdownPipeline } from "../helpers/productionSchema";
import { getEditorMarkdownForSync } from "../../webview/utils/markdownSerialization";
import { makeSyncEditor } from "../helpers/syncSaveEditor";
import { setPreserveHtmlComments } from "../../webview/extensions/htmlComment";

// `preserveHtmlComments` defaults to true in settings; the webview applies it
// from the settings message, so mirror that default here.
setPreserveHtmlComments(true);

const { markdown } = productionMarkdownPipeline();

function save(md: string): string {
  return getEditorMarkdownForSync(makeSyncEditor(md).editor as never);
}

const fixture = fs.readFileSync(
  path.join(__dirname, "../fixtures/flow-roundtrip.md"),
  "utf8",
);

// Known normalisation: the serializer never writes a final newline, so the
// fixture's trailing "\n" (kept for editors and linters) is not reproduced.
const canonical = fixture.replace(/\n$/, "");

function nodeTypes(doc: JSONContent): Set<string> {
  const types = new Set<string>();
  const walk = (n: JSONContent) => {
    if (n.type) types.add(n.type);
    n.marks?.forEach((m) => types.add(`mark:${m.type}`));
    n.content?.forEach(walk);
  };
  walk(doc);
  return types;
}

describe("Flow round-trip fixture", () => {
  it("saves the fixture byte-for-byte", () => {
    expect(save(fixture)).toBe(canonical);
  });

  it("is stable when saved twice", () => {
    const once = save(fixture);
    expect(save(once)).toBe(once);
  });

  it("round-trips the \\newpage page-break token byte-faithfully", () => {
    const md =
      "# Launch Checklist\n\nFirst page.\n\n\\newpage\n\n## Risks\n\n---\n\nSecond page.\n";
    expect(save(md)).toBe(md.replace(/\n$/, ""));
  });

  it("parses every element into its own node, not plain text", () => {
    const types = nodeTypes(markdown.parse(fixture));
    for (const expected of [
      "heading",
      "tocBlock",
      "mark:bold",
      "mark:italic",
      "mark:strike",
      "mark:code",
      "mark:underline",
      "mark:highlight",
      "mark:link",
      "mark:textStyle",
      "markdownFileLink",
      "wikilink",
      "image",
      "bulletList",
      "orderedList",
      "taskList",
      "table",
      "githubAlert",
      "blockquote",
      "codeBlock",
      "mermaid",
      "linkedContent",
      "linkedContentTable",
      "htmlCommentBlock",
      "genericHtmlBlock",
      "horizontalRule",
    ]) {
      expect(types).toContain(expected);
    }
  });
});

describe("documented normalisations on save (§10.3)", () => {
  it.each([
    ["`*` bullets", "* a\n* b", "- a\n- b"],
    ["`+` bullets", "+ a\n+ b", "- a\n- b"],
    ["setext h1", "Title\n=====", "# Title"],
    ["setext h2", "Sub\n---", "## Sub"],
    ["`1)` ordered list", "1) a\n2) b", "1. a\n2. b"],
    ["reference link", "[t][r]\n\n[r]: https://x.com", "[t](https://x.com)"],
    ["autolink", "<https://x.com>", "[https://x.com](https://x.com)"],
    ["tilde fence", "~~~\ncode\n~~~", "```\ncode\n```"],
    ["indented code", "    code", "```\ncode\n```"],
    ["`[X]` task", "- [X] done", "- [x] done"],
    ["4-space nesting", "- a\n    - b", "- a\n  - b"],
    ["single-tilde strike", "~x~", "~~x~~"],
    // Blank lines between blocks: the parser keeps an odd count (2k+1 blank
    // lines are k empty paragraphs) and the save writes it back; an even
    // count loses one line (spec 135).
    ["three blank lines kept", "A\n\n\n\nB", "A\n\n\n\nB"],
    ["five blank lines kept", "A\n\n\n\n\n\nB", "A\n\n\n\n\n\nB"],
    ["two blank lines → one", "A\n\n\nB", "A\n\nB"],
    ["four blank lines → three", "A\n\n\n\n\nB", "A\n\n\n\nB"],
    ["ATX closing sequence", "# Title #", "# Title"],
    [
      "bare URL",
      "see https://x.com now",
      "see [https://x.com](https://x.com) now",
    ],
    ["`<br>` outside a table", "a<br>b", "a\\\nb"],
    [
      "unneeded escapes",
      "snake\\_case \\[x\\] 2 \\* 3",
      "snake_case [x] 2 * 3",
    ],
    ["escaped backslash at paragraph end", "foo\\\\", "foo\\"],
    [
      "unpadded table",
      "| L | R |\n| :-- | --: |\n| a | b |",
      "| L   | R   |\n| :-- | --: |\n| a   | b   |",
    ],
  ])("%s", (_label, input, expected) => {
    expect(save(input)).toBe(expected);
    expect(save(expected)).toBe(expected);
  });
});

describe("documented as kept on save (spec 135)", () => {
  it.each([
    ["prose characters", "snake_case, a < b, 2 * 3, path\\to and $5"],
    ["bracketed text", "[x] not a link"],
    ["character references", "AT&T &amp; &lt;b&gt; &copy; &#169; &#x41;"],
    ["backslash hard break", "one\\\ntwo"],
    ["two-space hard break", "one  \ntwo"],
    ["soft line break", "one\ntwo"],
    ["needed escapes", "\\*not emphasis\\* and \\[a\\](b)"],
    [
      "line-leading escapes",
      "\\# not a heading\n\n1\\. not a list\n\n\\- not a bullet",
    ],
    [
      "inline HTML",
      "Press <kbd>Ctrl</kbd>, x<sup>2</sup>, <mark>hi</mark>, <u>u</u>",
    ],
    ["literal task marker in a bullet", "- \\[x\\] not a task"],
  ])("%s", (_label, md) => {
    expect(save(md)).toBe(md);
  });
});
