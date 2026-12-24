/** @jest-environment jsdom */

/**
 * Spec 135: the minimal Markdown text escaper, the hard-break marker and the
 * literal character references. Pure cases call the escaper directly; the
 * "through the save path" cases use the production pipeline and
 * `getEditorMarkdownForSync`.
 */

import {
  escapeMarkdownText,
  readCharacterReference,
  renderCharacterReference,
  type EscapeContext,
} from "../../../webview/utils/markdownEscaper";
import {
  hardBreakMarkerFromRaw,
  renderHardBreakMarkdown,
} from "../../../webview/extensions/hardBreakMarkdown";
import { getEditorMarkdownForSync } from "../../../webview/utils/markdownSerialization";
import { makeSyncEditor } from "../../helpers/syncSaveEditor";
import { productionMarkdownPipeline } from "../../helpers/productionSchema";

const paragraph: EscapeContext = {
  prev: "",
  next: "",
  lineStart: true,
  blockStart: true,
  listItemStart: false,
  inLink: false,
  headingEnd: false,
};

const escape = (text: string, ctx: Partial<EscapeContext> = {}) =>
  escapeMarkdownText(text, { ...paragraph, ...ctx });

const save = (md: string) =>
  getEditorMarkdownForSync(makeSyncEditor(md).editor as never);
const parse = (md: string) => makeSyncEditor(md).parse(md);

describe("escapeMarkdownText", () => {
  it.each([
    ["intraword underscore", "snake_case"],
    ["spaced star", "2 * 3"],
    ["lone less-than", "a < b"],
    ["ampersand", "AT&T & co &; &#; &nosuchname;"],
    ["backslash before a letter", "path\\to"],
    ["brackets not followed by ( or [", "[x] and [y]."],
    ["dollar", "$5"],
    ["number without a list marker", "1.5 million"],
  ])("leaves %s alone", (_n, text) => {
    expect(escape(text)).toBe(text);
  });

  it.each([
    ["emphasis stars", "*a*", "\\*a\\*"],
    ["emphasis underscores", "_a_", "\\_a\\_"],
    ["strike tildes", "~a~", "\\~a\\~"],
    ["backtick", "a `b", "a \\`b"],
    ["inline link", "[a](b)", "\\[a\\](b)"],
    ["full reference", "[a][b]", "\\[a\\][b]"],
    ["wikilink", "[[w]]", "\\[\\[w\\]\\]"],
    ["footnote", "[^1]", "\\[^1\\]"],
    ["tag", "<div>", "\\<div>"],
    ["autolink", "<http://x>", "\\<http://x>"],
    ["backslash before punctuation", "\\*", "\\\\\\*"],
    ["named reference", "&copy;", "\\&copy;"],
    ["basic reference", "AT&amp;T", "AT\\&amp;T"],
    ["numeric reference", "&#169; &#x41;", "\\&#169; \\&#x41;"],
  ])("escapes %s", (_n, text, expected) => {
    expect(escape(text)).toBe(expected);
  });

  it.each([
    ["heading", "# a", "\\# a"],
    ["bullet", "- a", "\\- a"],
    ["plus bullet", "+ a", "\\+ a"],
    ["star bullet", "* a", "\\* a"],
    ["ordered list", "2026. A year", "2026\\. A year"],
    ["ordered list with )", "1) a", "1\\) a"],
    ["blockquote", "> a", "\\> a"],
    ["tilde fence", "~~~ a", "\\~~~ a"],
    ["thematic break", "---", "\\---"],
    ["link reference definition", "[a]: b", "\\[a\\]: b"],
  ])("escapes a line-leading %s", (_n, text, expected) => {
    expect(escape(text)).toBe(expected);
  });

  it("does not apply line-leading rules mid-line or in headings", () => {
    expect(escape("# a", { lineStart: false, prev: null })).toBe("# a");
    expect(escape("- a", { lineStart: false })).toBe("- a");
  });

  it("escapes a setext underline only after the first line", () => {
    expect(escape("==", { blockStart: true })).toBe("==");
    expect(escape("==", { blockStart: false })).toBe("\\==");
  });

  it("escapes a literal task marker only at the start of a list item", () => {
    expect(escape("[x] a")).toBe("[x] a");
    expect(escape("[x] a", { listItemStart: true })).toBe("\\[x\\] a");
  });

  it("escapes a trailing heading closing sequence", () => {
    expect(escape("C #", { lineStart: false, headingEnd: true })).toBe("C \\#");
    expect(escape("C#", { lineStart: false, headingEnd: true })).toBe("C#");
  });

  it("escapes every bracket in a link label", () => {
    expect(escape("[a", { inLink: true })).toBe("\\[a");
  });

  it("is conservative next to an unknown neighbour", () => {
    expect(escape("a_", { next: null })).toBe("a\\_");
    expect(escape("[a", { next: null })).toBe("\\[a");
    expect(escape("a]", { prev: null, lineStart: false })).toBe("a\\]");
    expect(escape("a\\", { next: null })).toBe("a\\\\");
  });

  it("escapes a backslash before a hard break but not at the block end", () => {
    expect(escape("a\\", { next: "\n" })).toBe("a\\\\");
    expect(escape("a\\", { next: "" })).toBe("a\\");
  });

  it("returns only the requested range of a run", () => {
    // `_` in "a_b" is intraword; escaping "_b" alone would add a backslash.
    expect(escapeMarkdownText("a_b", paragraph, 1, 3)).toBe("_b");
  });
});

describe("character references", () => {
  it.each([
    ["&amp;", "&"],
    ["&lt;", "<"],
    ["&copy;", "\u00a9"],
    ["&nbsp;", "\u00a0"],
    ["&#169;", "\u00a9"],
    ["&#x1F600;", "\u{1F600}"],
    ["&#0;", "\ufffd"],
  ])("reads %s", (raw, text) => {
    expect(readCharacterReference(`${raw} tail`)).toEqual({ raw, text });
  });

  it.each(["&nosuchname;", "&copyx;", "&copy", "& amp;", "&#;", "&#12345678;"])(
    "rejects %s",
    (src) => {
      expect(readCharacterReference(src)).toBeNull();
    },
  );

  it("writes the source form once per repetition, or null when edited", () => {
    expect(renderCharacterReference("<", "&lt;")).toBe("&lt;");
    expect(renderCharacterReference("<<", "&lt;")).toBe("&lt;&lt;");
    expect(renderCharacterReference("x", "&lt;")).toBeNull();
    expect(renderCharacterReference("<", 3)).toBeNull();
  });
});

describe("hard break markers", () => {
  it.each([
    ["\\\n", "backslash"],
    ["  \n", "spaces"],
    ["   \n", "spaces"],
    ["\n", "newline"],
    ["<br>", null],
    [undefined, null],
  ])("reads %j as %s", (raw, marker) => {
    expect(hardBreakMarkerFromRaw(raw)).toBe(marker);
  });

  it("writes each marker back, and a typed break as backslash-newline", () => {
    expect(renderHardBreakMarkdown("backslash")).toBe("\\\n");
    expect(renderHardBreakMarkdown("spaces")).toBe("  \n");
    expect(renderHardBreakMarkdown("newline")).toBe("\n");
    expect(renderHardBreakMarkdown(null)).toBe("\\\n");
  });
});

describe("through the save path", () => {
  it.each([
    "**bold** then _x",
    "a *b* c and **d**_e_",
    "[see **bold**](https://x.com) and [a\\[b](u)",
    "- \\# heading-like item\n- \\> quote-like item",
    "> \\- quoted dash",
    "# Heading with \\#",
    "line\\\n\\# after a break",
    "| a\\_b | c |\n| --- | --- |\n| 1 | 2 |",
    "`code with * and _ and [x](y)`",
  ])("%j keeps its meaning and is stable", (md) => {
    const once = save(md);
    expect(parse(once)).toEqual(parse(md));
    expect(save(once)).toBe(once);
  });

  it("shows a reference decoded and saves its source form", () => {
    const md = "&#169; AT&amp;T &lt;T&gt; &copy;&nbsp;x";
    const doc = parse(md) as {
      content: Array<{ content: Array<{ text: string }> }>;
    };
    const shown = doc.content[0].content.map((n) => n.text).join("");
    expect(shown).toBe("\u00a9 AT&T <T> \u00a9\u00a0x");
    expect(JSON.stringify(doc)).toContain('"raw":"&#169;"');
    expect(save(md)).toBe(md);
  });

  it("keeps references in table cells", () => {
    const md = "| A&amp;B | &lt;T&gt; |\n| --- | --- |\n| &#169; | x |";
    const out = save(md);
    expect(out).toContain("A&amp;B");
    expect(out).toContain("&lt;T&gt;");
    expect(out).toContain("&#169;");
    expect(save(out)).toBe(out);
  });

  it("escapes typed text that reads as a reference, so it stays literal", () => {
    const { markdown } = productionMarkdownPipeline();
    const doc = {
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [{ type: "text", text: "type &copy; or &amp; or AT&T" }],
        },
      ],
    };
    const out = markdown.serialize(doc);
    expect(out).toBe("type \\&copy; or \\&amp; or AT&T");
    expect(parse(out)).toEqual(doc);
  });

  it("escapes a reference written as \\&copy; on the next save too", () => {
    expect(save("\\&copy; stays literal")).toBe("\\&copy; stays literal");
  });
});
