/**
 * Tests for BlankLinePlaceholder extension and injectBlankLinePlaceholders utility.
 *
 * Mocks Node.create to capture the config callbacks (parseMarkdown, renderMarkdown,
 * renderHTML, addAttributes, parseHTML) so they can be exercised without a live editor.
 */

// ── Capture Node.create config ────────────────────────────────────────────────

let capturedConfig: Record<string, any> = {};

jest.mock("@tiptap/core", () => ({
  Node: {
    create: jest.fn((config: Record<string, any>) => {
      capturedConfig = config;
      return { name: config.name as string, _config: config };
    }),
  },
}));

import {
  BlankLinePlaceholder,
  injectBlankLinePlaceholders,
} from "../../webview/extensions/blankLinePlaceholder";

// ── Extension identity ────────────────────────────────────────────────────────

describe("BlankLinePlaceholder — extension identity", () => {
  it("has the correct name", () => {
    expect((BlankLinePlaceholder as any).name).toBe("blankLinePlaceholder");
  });
});

// ── addOptions ────────────────────────────────────────────────────────────────

describe("BlankLinePlaceholder — addOptions", () => {
  it("returns default blankCount of 1", () => {
    const opts = capturedConfig.addOptions?.();
    expect(opts).toEqual({ blankCount: 1 });
  });
});

// ── addAttributes ─────────────────────────────────────────────────────────────

describe("BlankLinePlaceholder — addAttributes", () => {
  it("defines blankCount attribute with default 1", () => {
    const attrs = capturedConfig.addAttributes?.();
    expect(attrs.blankCount.default).toBe(1);
  });

  it("parseHTML reads data-blank-count attribute", () => {
    const attrs = capturedConfig.addAttributes?.();
    const el = document.createElement("p");
    el.setAttribute("data-blank-count", "3");
    expect(attrs.blankCount.parseHTML(el)).toBe(3);
  });

  it("parseHTML falls back to 1 when attribute is missing", () => {
    const attrs = capturedConfig.addAttributes?.();
    const el = document.createElement("p");
    expect(attrs.blankCount.parseHTML(el)).toBe(1);
  });

  it("renderHTML serialises blankCount to data-blank-count string", () => {
    const attrs = capturedConfig.addAttributes?.();
    expect(attrs.blankCount.renderHTML({ blankCount: 2 })).toEqual({
      "data-blank-count": "2",
    });
  });

  it("renderHTML falls back to '1' when blankCount is undefined", () => {
    const attrs = capturedConfig.addAttributes?.();
    expect(attrs.blankCount.renderHTML({})).toEqual({
      "data-blank-count": "1",
    });
  });
});

// ── parseHTML ─────────────────────────────────────────────────────────────────

describe("BlankLinePlaceholder — parseHTML", () => {
  it("matches p[data-flow-blank] tag", () => {
    const rules = capturedConfig.parseHTML?.();
    expect(rules).toHaveLength(1);
    expect(rules[0].tag).toBe("p[data-flow-blank]");
  });

  it("getAttrs returns blankCount from data-blank-count", () => {
    const rules = capturedConfig.parseHTML?.();
    const el = document.createElement("p");
    el.setAttribute("data-blank-count", "4");
    expect(rules[0].getAttrs(el)).toEqual({ blankCount: 4 });
  });

  it("getAttrs falls back to 1 when data-blank-count is absent", () => {
    const rules = capturedConfig.parseHTML?.();
    const el = document.createElement("p");
    expect(rules[0].getAttrs(el)).toEqual({ blankCount: 1 });
  });

  it("getAttrs returns false for string input (non-element)", () => {
    const rules = capturedConfig.parseHTML?.();
    expect(rules[0].getAttrs("somestring")).toBe(false);
  });
});

// ── renderHTML ────────────────────────────────────────────────────────────────

describe("BlankLinePlaceholder — renderHTML", () => {
  it("renders p tag with expected attributes and zero-height style", () => {
    const result = capturedConfig.renderHTML?.({
      HTMLAttributes: { "data-blank-count": "2" },
    });
    expect(result[0]).toBe("p");
    const attrs = result[1];
    expect(attrs["data-flow-blank"]).toBe("");
    expect(attrs["data-blank-count"]).toBe("2");
    expect(attrs["aria-hidden"]).toBe("true");
    expect(attrs.style).toContain("height: 0");
  });

  it("defaults data-blank-count to '1' when not provided in HTMLAttributes", () => {
    const result = capturedConfig.renderHTML?.({ HTMLAttributes: {} });
    expect(result[1]["data-blank-count"]).toBe("1");
  });
});

// ── parseMarkdown ─────────────────────────────────────────────────────────────

describe("BlankLinePlaceholder — parseMarkdown", () => {
  function parse(raw: string, type = "space") {
    return capturedConfig.parseMarkdown?.({ type, raw });
  }

  it("returns empty array for non-space token types", () => {
    expect(parse("paragraph text", "paragraph")).toEqual([]);
  });

  it("returns empty array for standard single blank line (\\n\\n)", () => {
    expect(parse("\n\n")).toEqual([]);
  });

  it("returns 1 placeholder for two blank lines (\\n\\n\\n)", () => {
    const result = parse("\n\n\n");
    expect(result).toHaveLength(1);
    expect(result[0]).toEqual({
      type: "blankLinePlaceholder",
      attrs: { blankCount: 1 },
    });
  });

  it("returns 2 placeholders for three blank lines (\\n\\n\\n\\n)", () => {
    const result = parse("\n\n\n\n");
    expect(result).toHaveLength(2);
    expect(result[0]).toEqual({
      type: "blankLinePlaceholder",
      attrs: { blankCount: 1 },
    });
  });

  it("returns 3 placeholders for four blank lines", () => {
    const result = parse("\n\n\n\n\n");
    expect(result).toHaveLength(3);
  });

  it("falls back to token.text when raw is absent", () => {
    const result = capturedConfig.parseMarkdown?.({
      type: "space",
      text: "\n\n\n",
    });
    expect(result).toHaveLength(1);
    expect(result[0]).toEqual({
      type: "blankLinePlaceholder",
      attrs: { blankCount: 1 },
    });
  });

  it("returns empty array when no newlines in raw (empty space token)", () => {
    expect(parse("")).toEqual([]);
  });
});

// ── renderMarkdown ────────────────────────────────────────────────────────────

describe("BlankLinePlaceholder — renderMarkdown", () => {
  function render(blankCount?: number) {
    return capturedConfig.renderMarkdown?.({
      attrs: blankCount !== undefined ? { blankCount } : {},
    });
  }

  it("emits one \\n for blankCount 1", () => {
    expect(render(1)).toBe("\n");
  });

  it("emits two \\n for blankCount 2", () => {
    expect(render(2)).toBe("\n\n");
  });

  it("emits five \\n for blankCount 5", () => {
    expect(render(5)).toBe("\n\n\n\n\n");
  });

  it("falls back to one \\n when blankCount is 0", () => {
    expect(render(0)).toBe("\n");
  });

  it("falls back to one \\n when attrs is empty", () => {
    expect(render()).toBe("\n");
  });
});

// ── injectBlankLinePlaceholders ───────────────────────────────────────────────

describe("injectBlankLinePlaceholders", () => {
  it("returns unchanged string when no extra blank lines exist", () => {
    expect(injectBlankLinePlaceholders("para1\n\npara2")).toBe(
      "para1\n\npara2",
    );
  });

  it("injects one placeholder for two blank lines (\\n\\n\\n)", () => {
    const result = injectBlankLinePlaceholders("a\n\n\nb");
    expect(result).toContain("data-flow-blank");
    expect(result).toContain('data-blank-count="1"');
  });

  it("injects two placeholders for three blank lines (\\n\\n\\n\\n)", () => {
    const result = injectBlankLinePlaceholders("a\n\n\n\nb");
    const matches = result.match(/data-flow-blank/g) ?? [];
    expect(matches).toHaveLength(2);
  });

  it("preserves text before and after the blank run", () => {
    const result = injectBlankLinePlaceholders("before\n\n\nafter");
    expect(result).toContain("before");
    expect(result).toContain("after");
  });

  it("handles multiple blank-line runs in one string", () => {
    const input = "a\n\n\nb\n\n\n\nc";
    const result = injectBlankLinePlaceholders(input);
    // First run: 1 extra blank → 1 placeholder; second run: 2 extra blanks → 2 placeholders
    const matches = result.match(/data-flow-blank/g) ?? [];
    expect(matches).toHaveLength(3);
  });

  it("handles empty string without error", () => {
    expect(injectBlankLinePlaceholders("")).toBe("");
  });

  it("handles string with only newlines", () => {
    const result = injectBlankLinePlaceholders("\n\n\n");
    expect(result).toContain("data-flow-blank");
  });

  it("emits placeholder with correct aria-hidden attribute", () => {
    const result = injectBlankLinePlaceholders("a\n\n\nb");
    expect(result).toContain('aria-hidden="true"');
  });

  it("wraps placeholder in \\n\\n...\\n\\n to preserve block separation", () => {
    const result = injectBlankLinePlaceholders("a\n\n\nb");
    // The replacement starts and ends with \n\n
    expect(result).toMatch(/\n\n.*data-flow-blank.*\n\n/s);
  });
});
