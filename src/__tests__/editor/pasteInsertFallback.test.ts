/** @jest-environment jsdom */

/**
 * Tests for insertPastedContent — the paste insertion boundary.
 *
 * Paste must never leave the webview broken, and must never silently throw the
 * user's formatting away. TipTap's `insertContentAt` calls `node.check()` on
 * parsed content and rethrows ProseMirror's `RangeError` as an uncaught error,
 * which tears down the editor, so insertion is wrapped in a fidelity ladder:
 *
 *   markdown/HTML as given → HTML re-parse (`repaired`) → plain text
 *
 * The HTML step matters: ProseMirror's `DOMParser` cannot build an invalid
 * document, so re-parsing keeps headings, lists, links, tables and images.
 * Only when that is impossible do we fall to plain text, and that outcome is
 * always reported to the user.
 *
 * Schema gaps themselves are covered by
 * `src/__tests__/webview/productionSchemaMarkdownFidelity.test.ts`; this file
 * covers the boundary's behaviour when a gap slips through anyway.
 */

import {
  insertPastedContent,
  plainTextToParagraphs,
} from "../../webview/utils/pasteHandler";

// The ladder logs every downgrade with console.error on purpose; keep the
// test output readable without asserting on the messages.
let consoleError: jest.SpyInstance;
beforeEach(() => {
  consoleError = jest.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => consoleError.mockRestore());

type InsertCall = { value: unknown; options?: unknown };

function makeEditor(behaviour: (call: InsertCall, index: number) => boolean) {
  const calls: InsertCall[] = [];
  const editor = {
    commands: {
      insertContent(value: unknown, options?: unknown) {
        const call = { value, options };
        calls.push(call);
        return behaviour(call, calls.length - 1);
      },
    },
  };
  return { editor: editor as any, calls };
}

describe("plainTextToParagraphs", () => {
  test("splits blank-line separated blocks into paragraphs", () => {
    expect(plainTextToParagraphs("one\n\ntwo")).toEqual([
      { type: "paragraph", content: [{ type: "text", text: "one" }] },
      { type: "paragraph", content: [{ type: "text", text: "two" }] },
    ]);
  });

  test("keeps single newlines as hard breaks inside one paragraph", () => {
    expect(plainTextToParagraphs("one\ntwo")).toEqual([
      {
        type: "paragraph",
        content: [
          { type: "text", text: "one" },
          { type: "hardBreak" },
          { type: "text", text: "two" },
        ],
      },
    ]);
  });

  test("normalises CRLF", () => {
    expect(plainTextToParagraphs("a\r\n\r\nb")).toHaveLength(2);
  });

  test("returns no nodes for blank input", () => {
    expect(plainTextToParagraphs("")).toEqual([]);
    expect(plainTextToParagraphs("   \n\n  ")).toEqual([]);
  });

  test("never emits a non-text node, whatever the input looks like", () => {
    const nodes = plainTextToParagraphs(
      "<script>x</script>\n\n- [ ] not a task\n\n![img](a.png)",
    );
    for (const node of nodes) {
      expect(node.type).toBe("paragraph");
      for (const child of node.content ?? []) {
        expect(["text", "hardBreak"]).toContain(child.type);
      }
    }
  });
});

describe("insertPastedContent", () => {
  test("reports 'inserted' and does not retry when insertion succeeds", () => {
    const { editor, calls } = makeEditor(() => true);

    const result = insertPastedContent(editor, "# Hello", {
      contentType: "markdown",
    });

    expect(result).toBe("inserted");
    expect(calls).toHaveLength(1);
    expect(calls[0]).toEqual({
      value: "# Hello",
      options: { contentType: "markdown" },
    });
  });

  test("re-parses through HTML — not plain text — when markdown is invalid", () => {
    const { editor, calls } = makeEditor((_call, index) => {
      if (index === 0) {
        throw new RangeError("Invalid content for node listItem: <paragraph(…");
      }
      return true;
    });

    const result = insertPastedContent(
      editor,
      "1. step\n\n   ![x](https://e.com/a.png)",
      { contentType: "markdown" },
      "1. step [image]",
    );

    expect(result).toBe("repaired");
    expect(calls).toHaveLength(2);
    // The structure survives: the retry is HTML, and the image is still in it.
    expect(typeof calls[1].value).toBe("string");
    expect(calls[1].value as string).toContain("<img");
    expect(calls[1].value as string).toContain("<ol");
  });

  test("passes HTML input straight back through without markdown conversion", () => {
    const { editor, calls } = makeEditor((_call, index) => {
      if (index === 0) throw new RangeError("Invalid content");
      return true;
    });

    const html = "<h1>Title</h1><p>body</p>";
    expect(insertPastedContent(editor, html)).toBe("repaired");
    expect(calls[1].value).toBe(html);
  });

  test("falls to plain text only when the HTML re-parse also fails", () => {
    const { editor, calls } = makeEditor((call) => {
      if (typeof call.value === "string")
        throw new RangeError("Invalid content");
      return true;
    });

    const result = insertPastedContent(
      editor,
      "1. step",
      { contentType: "markdown" },
      "1. step",
    );

    expect(result).toBe("plainText");
    expect(calls[calls.length - 1].value).toEqual(
      plainTextToParagraphs("1. step"),
    );
  });

  test("reports 'failed' when every rung of the ladder throws", () => {
    const { editor } = makeEditor(() => {
      throw new Error("editor is toast");
    });

    expect(insertPastedContent(editor, "x", undefined, "x")).toBe("failed");
  });

  test("reports 'failed' when there is nothing insertable at all", () => {
    const { editor } = makeEditor((_call, index) => {
      if (index === 0) throw new RangeError("Invalid content");
      return true;
    });

    expect(insertPastedContent(editor, "   ", undefined, "   ")).toBe("failed");
  });

  test("treats a declined insert (false, no throw) as a failed rung", () => {
    // `insertContentAt` can return false without throwing and insert nothing.
    // Reporting that as success would silently drop the whole paste.
    const { editor, calls } = makeEditor((call) =>
      typeof call.value !== "string" ? true : false,
    );

    const result = insertPastedContent(
      editor,
      "# hi\n\n![a](https://e.com/a.png)",
      { contentType: "markdown" },
      "hi",
    );

    expect(result).toBe("plainText");
    // markdown rung, HTML rung, then plain-text nodes.
    expect(calls).toHaveLength(3);
  });

  test("logs every downgrade so it is visible without debug mode", () => {
    const { editor } = makeEditor((_call, index) => {
      if (index === 0) throw new RangeError("Invalid content");
      return true;
    });

    insertPastedContent(editor, "# hi", { contentType: "markdown" }, "# hi");

    expect(consoleError).toHaveBeenCalled();
  });

  test("never propagates the exception to the caller", () => {
    const { editor } = makeEditor(() => {
      throw new RangeError("Invalid content for node listItem");
    });

    expect(() =>
      insertPastedContent(editor, "boom", undefined, "boom"),
    ).not.toThrow();
  });
});
