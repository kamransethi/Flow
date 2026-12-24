/** @jest-environment jsdom */

/**
 * Spec 135 acceptance tests. Every assertion runs through the REAL save path,
 * `getEditorMarkdownForSync` (per-block serialize + sentinel clean-up +
 * compressMarkdown), never the `sanitizeSerializedMarkdown` fallback.
 */

import { getEditorMarkdownForSync } from "../../webview/utils/markdownSerialization";
import { makeSyncEditor } from "../helpers/syncSaveEditor";

function save(md: string, compression = {}): string {
  const { editor } = makeSyncEditor(md);
  return getEditorMarkdownForSync(editor as never, compression);
}

function parse(md: string) {
  return makeSyncEditor(md).parse(md);
}

function countNodes(doc: unknown, type: string): number {
  const n = doc as { type?: string; content?: unknown[] };
  return (
    (n.type === type ? 1 : 0) +
    (n.content ?? []).reduce<number>((a, c) => a + countNodes(c, type), 0)
  );
}

// ── AC1: the reassessment 4.1 fixture, one row per paragraph ────────────────

const unchangedRows: Array<[string, string]> = [
  ["snake_case", "snake_case and foo_bar_baz"],
  ["lt and gt", "a < b and c > d"],
  ["entities", "AT&T and &copy; and &#169;"],
  ["bracketed text", "[x] not a link"],
  ["stars with spaces", "2 * 3 * 4"],
  ["backslashes in a path", "path\\to\\file"],
  ["dollars", "price is $5 and $6"],
  ["inline html", "<kbd>Ctrl</kbd>"],
  ["backslash hard break", "line one\\\nline two"],
];

describe("AC1: prose is not rewritten by the real save path", () => {
  it.each(unchangedRows)("%s is saved byte-identical", (_name, md) => {
    expect(save(md)).toBe(md);
  });

  it("saves the whole 4.1 fixture document unchanged (dirty-doc shape)", () => {
    const doc = unchangedRows.map(([, md]) => md).join("\n\n");
    expect(save(doc)).toBe(doc);
  });

  it("keeps ~ok~ either as written or as the documented ~~ok~~", () => {
    expect(["~ok~ single tilde", "~~ok~~ single tilde"]).toContain(
      save("~ok~ single tilde"),
    );
  });

  it("keeps a two-space break as a break, never lost", () => {
    const out = save("two-space break  \nnext");
    expect(out).toMatch(/^two-space break(\\| {2})\nnext$/);
  });

  it("does not turn &#169; into the copyright sign", () => {
    expect(save("&#169; 2026")).toBe("&#169; 2026");
  });
});

// ── AC2 + AC3: meaning-changing text is still escaped; round trip is stable ──

const literalRows: Array<[string, string]> = [
  ["literal asterisks", "\\*not emphasis\\*"],
  ["literal underscores", "\\_x\\_"],
  ["literal link syntax", "\\[a\\](b)"],
  ["literal wikilink brackets", "\\[\\[wiki\\]\\]"],
  ["literal tag", "\\<div>"],
  ["literal entity", "&amp;amp; stays literal"],
  ["line-leading #", "\\# not a heading"],
  ["line-leading -", "\\- not a list"],
  ["line-leading 1.", "1\\. not a list"],
  ["line-leading >", "\\> not a quote"],
  ["literal escaped star", "\\\\\\*"],
];

describe("AC2/AC3: meaning is preserved and saves are idempotent", () => {
  it.each([...literalRows, ...unchangedRows])(
    "%s parses to the same document after save",
    (_name, md) => {
      const saved = save(md);
      expect(parse(saved)).toEqual(parse(md));
    },
  );

  it.each([...literalRows, ...unchangedRows])(
    "%s is stable when saved twice",
    (_name, md) => {
      const once = save(md);
      expect(save(once)).toBe(once);
    },
  );

  it.each(literalRows)("%s keeps its escape in the saved text", (_n, md) => {
    expect(save(md)).toBe(md);
  });

  it("does not leave a bare line-leading marker that would re-parse as a block", () => {
    for (const lead of ["# x", "- x", "1. x", "> x"]) {
      const doc = parse(`\\${lead}`);
      expect(countNodes(doc, "heading")).toBe(0);
      expect(countNodes(doc, "bulletList")).toBe(0);
      expect(countNodes(doc, "orderedList")).toBe(0);
      expect(countNodes(doc, "blockquote")).toBe(0);
      expect(save(`\\${lead}`)).not.toBe(lead);
    }
  });
});

// ── AC4: hard breaks survive ────────────────────────────────────────────────

const breakContexts: Array<[string, string]> = [
  ["paragraph", "first\\\nsecond"],
  ["paragraph (two spaces)", "first  \nsecond"],
  ["list item", "- first\\\n  second"],
  ["list item (two spaces)", "- first  \n  second"],
  ["blockquote", "> first\\\n> second"],
  ["blockquote (two spaces)", "> first  \n> second"],
  ["paragraph after heading", "# Title\n\nfirst\\\nsecond"],
  ["paragraph after heading (two spaces)", "# Title\n\nfirst  \nsecond"],
];

describe("AC4: hard breaks survive a save", () => {
  it.each(breakContexts)("%s keeps its break", (_n, md) => {
    const saved = save(md);
    expect(saved).toMatch(/first(\\| {2})\n(?:> | {2})?second/);
    expect(countNodes(parse(saved), "hardBreak")).toBe(
      countNodes(parse(md), "hardBreak"),
    );
    expect(countNodes(parse(saved), "hardBreak")).toBeGreaterThan(0);
  });

  it("still trims trailing spaces that do not encode a break", () => {
    const saved = save("ends with spaces   \n\nnext paragraph");
    for (const line of saved.split("\n")) {
      expect(line).toBe(line.replace(/[ \t]+$/, ""));
    }
  });
});

// ── AC5: compressTables only touches table lines ────────────────────────────

describe("AC5: compressTables leaves non-table lines alone", () => {
  const options = { compressTables: true };

  it("keeps prose containing two pipes byte-identical", () => {
    const md = "choose a | b | c from the list";
    expect(save(md, options)).toBe(md);
  });

  it("keeps inline code containing pipes byte-identical", () => {
    const md = "run `cat x | grep y | wc -l` now";
    expect(save(md, options)).toBe(md);
  });

  it("keeps code fence content byte-identical", () => {
    const md = "```\na | b | c\n```";
    expect(save(md, options)).toBe(md);
  });

  it("still compresses real table lines", () => {
    const out = save("| Name | Age |\n| --- | --- |\n| Bob | 3 |", options);
    expect(out).toMatch(/^\|Name\|Age\|$/m);
    expect(out).toMatch(/^\|Bob\|3\|$/m);
  });

  it("compresses the table but not the prose next to it", () => {
    const out = save(
      "a | b | c\n\n| Name | Age |\n| --- | --- |\n| Bob | 3 |",
      options,
    );
    expect(out.split("\n")[0]).toBe("a | b | c");
    expect(out).toMatch(/^\|Name\|Age\|$/m);
  });
});

// ── AC6 (serializer half): a throwing block aborts, never drops ─────────────

describe("AC6: a throwing block serializer never silently drops the block", () => {
  it("throws or keeps the block, but never returns a document without it", () => {
    const md = "Before\n\n# Important heading\n\nAfter";
    const { editor } = makeSyncEditor(md, { throwOnBlockType: "heading" });
    const errorSpy = jest.spyOn(console, "error").mockImplementation(() => {});
    let result: string | undefined;
    let threw = false;
    try {
      result = getEditorMarkdownForSync(editor as never);
    } catch {
      threw = true;
    }
    errorSpy.mockRestore();
    if (!threw) {
      expect(result).toContain("Important heading");
    }
  });

  it("aborts rather than returning a partial document", () => {
    const md = "Before\n\n# Important heading\n\nAfter";
    const { editor } = makeSyncEditor(md, { throwOnBlockType: "heading" });
    const errorSpy = jest.spyOn(console, "error").mockImplementation(() => {});
    expect(() => getEditorMarkdownForSync(editor as never)).toThrow();
    errorSpy.mockRestore();
  });
});
