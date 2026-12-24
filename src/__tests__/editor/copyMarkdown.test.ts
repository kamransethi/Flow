/** @jest-environment node */

/**
 * Tests for copyMarkdown - Copy selection as markdown
 *
 * Tests the copy functionality that serializes editor selection to markdown
 * and copies it to the system clipboard.
 */

// Mock navigator.clipboard before importing the module
const mockWriteText = jest.fn();
const mockReadText = jest.fn();
const mockExecCommand = jest.fn();
const mockQuerySelector = jest.fn();

// Set up global mocks
Object.defineProperty(global, "navigator", {
  value: {
    clipboard: {
      writeText: mockWriteText,
      readText: mockReadText,
    },
  },
  writable: true,
});

Object.defineProperty(global, "document", {
  value: {
    createElement: jest.fn(() => ({
      value: "",
      style: {},
      select: jest.fn(),
    })),
    body: {
      appendChild: jest.fn(),
      removeChild: jest.fn(),
    },
    execCommand: mockExecCommand,
    querySelector: mockQuerySelector,
  },
  writable: true,
});

import {
  copyToClipboard,
  showCopyFeedback,
  showNoSelectionFeedback,
  getSelectionAsMarkdown,
  pasteMarkdownIntoEditor,
} from "../../webview/utils/copyMarkdown";

describe("copyMarkdown", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockWriteText.mockResolvedValue(undefined);
    mockExecCommand.mockReturnValue(true);
    mockQuerySelector.mockReturnValue(null); // default: no button found
  });

  describe("copyToClipboard", () => {
    it("should use Clipboard API when available", async () => {
      const markdown = "# Test Heading";

      const result = await copyToClipboard(markdown);

      expect(result.success).toBe(true);
      expect(result.markdown).toBe(markdown);
      expect(mockWriteText).toHaveBeenCalledWith(markdown);
    });

    it("should return success with correct markdown", async () => {
      const markdown = "**bold** and *italic*";

      const result = await copyToClipboard(markdown);

      expect(result.success).toBe(true);
      expect(result.markdown).toBe(markdown);
    });

    it("should fallback to execCommand when Clipboard API fails", async () => {
      mockWriteText.mockRejectedValue(new Error("Permission denied"));

      const markdown = "Test content";
      const result = await copyToClipboard(markdown);

      expect(result.success).toBe(true);
      expect(mockExecCommand).toHaveBeenCalledWith("copy");
    });

    it("should return failure when both methods fail", async () => {
      mockWriteText.mockRejectedValue(new Error("Permission denied"));
      mockExecCommand.mockReturnValue(false);

      const result = await copyToClipboard("Test");

      expect(result.success).toBe(false);
      expect(result.error).toBeDefined();
    });

    it("should handle empty string", async () => {
      const result = await copyToClipboard("");

      expect(result.success).toBe(true);
      expect(result.markdown).toBe("");
    });

    it("should handle multiline markdown", async () => {
      const markdown = `# Heading

This is a paragraph.

- List item 1
- List item 2

\`\`\`javascript
const x = 1;
\`\`\``;

      const result = await copyToClipboard(markdown);

      expect(result.success).toBe(true);
      expect(result.markdown).toBe(markdown);
    });

    it("should handle special characters", async () => {
      const markdown = '`code` and **<html>** & "quotes"';

      const result = await copyToClipboard(markdown);

      expect(result.success).toBe(true);
      expect(result.markdown).toBe(markdown);
    });

    it("should handle unicode content", async () => {
      const markdown = "# 你好世界 🌍\n\nПривет мир";

      const result = await copyToClipboard(markdown);

      expect(result.success).toBe(true);
      expect(result.markdown).toBe(markdown);
    });
  });

  describe("showCopyFeedback", () => {
    let mockButton: { classList: { add: jest.Mock; remove: jest.Mock } };

    beforeEach(() => {
      jest.useFakeTimers();
      mockButton = { classList: { add: jest.fn(), remove: jest.fn() } };
      mockQuerySelector.mockReturnValue(mockButton);
    });

    afterEach(() => {
      jest.useRealTimers();
    });

    it("adds .copied class on successful copy", () => {
      showCopyFeedback(true);
      expect(mockButton.classList.add).toHaveBeenCalledWith("copied");
    });

    it("removes .copied class after 1500 ms", () => {
      showCopyFeedback(true);
      jest.advanceTimersByTime(1500);
      expect(mockButton.classList.remove).toHaveBeenCalledWith("copied");
    });

    it("adds .copy-failed class on failed copy", () => {
      showCopyFeedback(false);
      expect(mockButton.classList.add).toHaveBeenCalledWith("copy-failed");
    });

    it("removes .copy-failed class after 1500 ms", () => {
      showCopyFeedback(false);
      jest.advanceTimersByTime(1500);
      expect(mockButton.classList.remove).toHaveBeenCalledWith("copy-failed");
    });

    it("does nothing when .copy-button element is absent", () => {
      mockQuerySelector.mockReturnValue(null);
      expect(() => showCopyFeedback(true)).not.toThrow();
    });
  });

  describe("showNoSelectionFeedback", () => {
    let mockButton: { classList: { add: jest.Mock; remove: jest.Mock } };

    beforeEach(() => {
      jest.useFakeTimers();
      mockButton = { classList: { add: jest.fn(), remove: jest.fn() } };
      mockQuerySelector.mockReturnValue(mockButton);
    });

    afterEach(() => {
      jest.useRealTimers();
    });

    it("adds .no-selection class when nothing is selected", () => {
      showNoSelectionFeedback();
      expect(mockButton.classList.add).toHaveBeenCalledWith("no-selection");
    });

    it("removes .no-selection class after 500 ms", () => {
      showNoSelectionFeedback();
      jest.advanceTimersByTime(500);
      expect(mockButton.classList.remove).toHaveBeenCalledWith("no-selection");
    });

    it("does nothing when .copy-button element is absent", () => {
      mockQuerySelector.mockReturnValue(null);
      expect(() => showNoSelectionFeedback()).not.toThrow();
    });
  });

  describe("getSelectionAsMarkdown", () => {
    // A minimal mock editor exercising only what getSelectionAsMarkdown
    // touches: state.selection, state.doc.slice, schema.topNodeType.create,
    // and the markdown manager's serialize(). Full round-trip behavior with
    // a real TipTap Editor is covered by the Playwright serialization tests.
    function makeMockEditor(opts: {
      empty: boolean;
      serialize?: (json: unknown) => string;
    }) {
      return {
        state: {
          selection: { from: 0, to: opts.empty ? 0 : 5, empty: opts.empty },
          doc: {
            slice: jest.fn(() => ({ content: "sliced-content" })),
          },
        },
        schema: {
          topNodeType: {
            create: jest.fn(() => ({
              toJSON: () => ({ type: "doc", content: [] }),
            })),
          },
        },
        markdown: opts.serialize ? { serialize: opts.serialize } : undefined,
      } as any;
    }

    it("returns null when the selection is empty", () => {
      const editor = makeMockEditor({ empty: true });
      expect(getSelectionAsMarkdown(editor)).toBeNull();
    });

    it("returns the serialized markdown for a non-empty selection", () => {
      const editor = makeMockEditor({
        empty: false,
        serialize: jest.fn(() => "**bold text**"),
      });
      expect(getSelectionAsMarkdown(editor)).toBe("**bold text**");
    });

    it("keeps literal section signs in serialized output", () => {
      const editor = makeMockEditor({
        empty: false,
        serialize: jest.fn(() => "line one§§line two"),
      });
      expect(getSelectionAsMarkdown(editor)).toBe("line one§§line two");
    });
  });

  describe("pasteMarkdownIntoEditor", () => {
    function makeMockEditor() {
      const run = jest.fn();
      const insertContent = jest.fn(() => ({ run }));
      const focus = jest.fn(() => ({ insertContent }));
      const chain = jest.fn(() => ({ focus }));
      return { editor: { chain } as any, chain, focus, insertContent, run };
    }

    it("reads the clipboard and inserts content with contentType: markdown", async () => {
      mockReadText.mockResolvedValue("# Heading\n\nSome *text*");
      const { editor, insertContent, run } = makeMockEditor();

      await pasteMarkdownIntoEditor(editor);

      expect(insertContent).toHaveBeenCalledWith("# Heading\n\nSome *text*", {
        contentType: "markdown",
      });
      expect(run).toHaveBeenCalled();
    });

    it("falls back to native paste when the clipboard read fails", async () => {
      mockReadText.mockRejectedValue(new Error("Permission denied"));
      const { editor, insertContent } = makeMockEditor();

      await pasteMarkdownIntoEditor(editor);

      expect(insertContent).not.toHaveBeenCalled();
      expect(mockExecCommand).toHaveBeenCalledWith("paste");
    });
  });
});
